import { describe, expect, it, vi } from 'vitest';

/** Fresh module state for the log and the edit chokepoint that feeds it. */
async function fresh(clear = true) {
  vi.resetModules();
  if (clear) localStorage.clear();
  const audit = await import('./auditLog');
  const history = await import('./editHistory');
  return { audit, history };
}

const AUDIT_KEY = 'variant-pricing-table.audit.v1:t1';

function edit(overrides: Record<string, unknown> = {}) {
  return {
    rowId: 't1-r1',
    columnId: 'price',
    previous: 10,
    next: 12,
    rowLabel: 'Cotton blend · 16 oz',
    columnLabel: 'RW price',
    ...overrides,
  };
}

describe('change log', () => {
  it('TC-AUD-01 records a cell edit with row, column, values and who', async () => {
    const { audit, history } = await fresh();
    history.setAuditTableId('t1');
    history.recordCellEdit(edit());

    const entries = audit.getAuditEntries('t1');
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      tableId: 't1',
      rowId: 't1-r1',
      rowLabel: 'Cotton blend · 16 oz',
      columnId: 'price',
      columnLabel: 'RW price',
      previous: 10,
      next: 12,
      source: 'edit',
      actor: 'Local user',
    });
    expect(entries[0].at).toBeGreaterThan(0);
  });

  it('TC-AUD-02 undo and redo appear as their own entries', async () => {
    const { audit, history } = await fresh();
    history.setAuditTableId('t1');
    history.recordCellEdit(edit());
    history.undoLastChange();
    history.redoLastChange();

    const entries = audit.getAuditEntries('t1');
    expect(entries.map((entry) => entry.source)).toEqual([
      'edit',
      'undo',
      'redo',
    ]);
    expect(entries[1]).toMatchObject({ previous: 12, next: 10 });
    expect(entries[2]).toMatchObject({ previous: 10, next: 12 });
  });

  it('TC-AUD-03 a bulk apply is one entry per cell with the batch label', async () => {
    const { audit, history } = await fresh();
    history.setAuditTableId('t1');
    history.recordBatchEdit(
      [edit(), edit({ rowId: 't1-r2', columnId: 'multiple', previous: 2, next: 2.5 })],
      'Global adjustment: prices +5%',
      'bulk',
    );

    const entries = audit.getAuditEntries('t1');
    expect(entries).toHaveLength(2);
    expect(entries.every((entry) => entry.source === 'bulk')).toBe(true);
    expect(entries.every((entry) => entry.batch === 'Global adjustment: prices +5%')).toBe(
      true,
    );
  });

  it('TC-AUD-04 logs are isolated per table and can be cleared', async () => {
    const { audit, history } = await fresh();
    history.setAuditTableId('t1');
    history.recordCellEdit(edit());
    history.setAuditTableId('t2');
    history.recordCellEdit(edit({ rowId: 't2-r1' }));

    expect(audit.getAuditEntries('t1')).toHaveLength(1);
    expect(audit.getAuditEntries('t2')).toHaveLength(1);

    audit.clearAuditLog('t1');
    expect(audit.getAuditEntries('t1')).toHaveLength(0);
    expect(audit.getAuditEntries('t2')).toHaveLength(1);
    expect(localStorage.getItem(AUDIT_KEY)).toBeNull();
  });

  it('TC-AUD-05 the log survives a reload', async () => {
    const { history } = await fresh();
    history.setAuditTableId('t1');
    history.recordCellEdit(edit());

    const reloaded = await fresh(false);
    const entries = reloaded.audit.getAuditEntries('t1');
    expect(entries).toHaveLength(1);
    expect(entries[0].next).toBe(12);
    expect(localStorage.getItem(AUDIT_KEY)).toContain('"version":2');
  });

  it('TC-AUD-06 keeps only the newest entries at the cap', async () => {
    const { audit } = await fresh();
    const inputs = Array.from({ length: audit.AUDIT_CAP + 5 }, (_value, index) => ({
      rowId: `t1-r${index}`,
      rowLabel: `Row ${index}`,
      columnId: 'price',
      columnLabel: 'Price',
      previous: index,
      next: index + 1,
      source: 'edit' as const,
    }));
    audit.appendAudit('t1', inputs);

    const entries = audit.getAuditEntries('t1');
    expect(entries).toHaveLength(audit.AUDIT_CAP);
    expect(entries[0].rowId).toBe('t1-r5');
    expect(entries[entries.length - 1].rowId).toBe(
      `t1-r${audit.AUDIT_CAP + 4}`,
    );

    // The displaced entries are parked, not forgotten.
    const overflow = audit.getAuditOverflow('t1');
    expect(overflow).toHaveLength(5);
    expect(overflow[0].rowId).toBe('t1-r0');
    expect(audit.getAuditOverflowNotice('t1')).toMatchObject({ dropped: 5 });
  });

  it('TC-AUD-07 stores and stamps a local display name', async () => {
    const { audit, history } = await fresh();
    audit.setAuditActor('  Dana  ');
    expect(audit.getAuditActor()).toBe('Dana');

    history.setAuditTableId('t1');
    history.recordCellEdit(edit());
    expect(audit.getAuditEntries('t1')[0].actor).toBe('Dana');

    audit.setAuditActor('   ');
    expect(audit.getAuditActor()).toBe('Local user');
  });

  it('TC-AUD-08 remaps row ids when a table is duplicated or restored', async () => {
    const { audit } = await fresh();
    audit.appendAudit('t1', [
      {
        rowId: 't1-r1',
        rowLabel: 'Row 1',
        columnId: 'price',
        columnLabel: 'Price',
        previous: 1,
        next: 2,
        source: 'edit',
      },
    ]);
    audit.copyAuditLog('t1', 't9');

    const copied = audit.getAuditEntries('t9');
    expect(copied).toHaveLength(1);
    expect(copied[0].tableId).toBe('t9');
    expect(copied[0].rowId).toBe('t9-r1');

    const remapped = audit.remapAuditEntries(
      audit.getAuditEntries('t1'),
      't1',
      't8',
    );
    expect(remapped[0].rowId).toBe('t8-r1');
  });

  it('TC-AUD-09 drops malformed persisted entries and unsafe ids', async () => {
    vi.resetModules();
    localStorage.clear();
    localStorage.setItem(
      AUDIT_KEY,
      JSON.stringify({
        version: 1,
        entries: [
          {
            id: 'a1',
            at: 1,
            actor: 'Dana',
            tableId: 't1',
            rowId: 't1-r1',
            rowLabel: 'Row',
            columnId: 'price',
            columnLabel: 'Price',
            previous: 1,
            next: 2,
            source: 'edit',
          },
          { id: 'broken' },
          {
            id: 'a2',
            at: 2,
            actor: 'Dana',
            tableId: 't1',
            rowId: '__proto__',
            rowLabel: 'Bad',
            columnId: 'price',
            columnLabel: 'Price',
            previous: 1,
            next: 2,
            source: 'edit',
          },
        ],
      }),
    );
    const audit = await import('./auditLog');
    const entries = audit.getAuditEntries('t1');
    expect(entries).toHaveLength(1);
    expect(entries[0].rowId).toBe('t1-r1');
  });

  it('TC-AUD-10 exports the filtered log as RFC 4180 CSV', async () => {
    const { audit } = await fresh();
    audit.appendAudit('t1', [
      {
        rowId: 't1-r1',
        rowLabel: 'Cotton, "blue"',
        columnId: 'price',
        columnLabel: 'Price',
        previous: 1,
        next: 2,
        source: 'bulk',
        batch: 'Prices +5%',
        at: 0,
      },
    ]);
    const csv = audit.buildAuditCsv(audit.getAuditEntries('t1'));
    const [header, line] = csv.split('\r\n');
    expect(header).toBe(
      'When,Who,Who ID,Row,Column,From,To,Source,Batch,Note,File,Key,Hash',
    );
    // The note column is filled by the caller's lookup, so an unannotated log
    // exports a blank column and an annotated one carries the reason.
    expect(header.split(',').length).toBe(13);
    expect(
      audit.buildAuditCsv(audit.getAuditEntries('t1'), () => 'Vendor raised cost'),
    ).toContain(',Vendor raised cost,');
    expect(line.split(',')[line.split(',').length - 1]).toMatch(/^[0-9a-f]{64}$/);
    expect(line).toContain('Before tracking');
    expect(line).toContain('"Cotton, ""blue"""');
    expect(line).toContain('Bulk adjust');
  });

  it('TC-AUD-12 records import provenance and keeps it across a reload', async () => {
    const { history } = await fresh();
    history.setAuditTableId('t1');
    history.recordBatchEdit([edit()], 'Import “spring prices.csv”', 'import', {
      file: '  spring prices.csv  ',
      fileKey: 'SKU',
      tableKey: 'SKU',
      fileRows: 40,
      rows: 1,
    });

    const reloaded = await fresh(false);
    const entry = reloaded.audit.getAuditEntries('t1')[0];
    expect(entry.batch).toBe('Import “spring prices.csv”');
    expect(entry.provenance).toEqual({
      file: 'spring prices.csv',
      fileKey: 'SKU',
      tableKey: 'SKU',
      fileRows: 40,
      rows: 1,
      addedRows: undefined,
      newColumns: undefined,
    });
    expect(reloaded.audit.describeAuditProvenance(entry.provenance)).toBe(
      'spring prices.csv · matched SKU → SKU · 40 file rows · 1 row changed',
    );

    const csv = reloaded.audit.buildAuditCsv([entry]);
    expect(csv.split('\r\n')[1]).toContain('spring prices.csv');
    expect(csv.split('\r\n')[1]).toContain('SKU → SKU');
  });

  it('TC-AUD-13 parks entries the cap drops and clears them on request', async () => {
    const { audit } = await fresh();
    const inputs = Array.from({ length: audit.AUDIT_CAP + 2 }, (_value, index) => ({
      rowId: `t1-r${index}`,
      rowLabel: `Row ${index}`,
      columnId: 'price',
      columnLabel: 'Price',
      previous: index,
      next: index + 1,
      source: 'edit' as const,
    }));
    audit.appendAudit('t1', inputs);

    const reloaded = await fresh(false);
    const overflow = reloaded.audit.getAuditOverflow('t1');
    expect(overflow).toHaveLength(2);
    expect(overflow[0].rowId).toBe('t1-r0');
    expect(
      localStorage.getItem('variant-pricing-table.audit-overflow.v1:t1'),
    ).toContain('"version":1');

    reloaded.audit.clearAuditOverflow('t1');
    expect(reloaded.audit.getAuditOverflow('t1')).toHaveLength(0);
    expect(
      localStorage.getItem('variant-pricing-table.audit-overflow.v1:t1'),
    ).toBeNull();
  });

  it('TC-AUD-14 drops a persisted entry whose provenance is malformed', async () => {
    const stored = {
      id: 'a1',
      at: 1,
      actor: 'Dana',
      tableId: 't1',
      rowId: 't1-r1',
      rowLabel: 'Row',
      columnId: 'price',
      columnLabel: 'Price',
      previous: 1,
      next: 2,
      source: 'import',
    };
    vi.resetModules();
    localStorage.clear();
    localStorage.setItem(
      AUDIT_KEY,
      JSON.stringify({
        version: 1,
        entries: [
          { ...stored, provenance: { file: 42 } },
          { ...stored, id: 'a2', provenance: { file: 'ok.csv', rows: 3 } },
        ],
      }),
    );
    const audit = await import('./auditLog');
    const entries = audit.getAuditEntries('t1');
    expect(entries).toHaveLength(1);
    expect(entries[0].provenance).toEqual({ file: 'ok.csv', rows: 3 });
  });

  it('TC-AUD-15 seals entries into a hash chain that survives a reload', async () => {
    const { history } = await fresh();
    history.setAuditTableId('t1');
    history.recordCellEdit(edit());
    history.recordCellEdit(edit({ previous: 12, next: 14 }));

    const reloaded = await fresh(false);
    const entries = reloaded.audit.getAuditEntries('t1');
    expect(entries.map((entry) => entry.seq)).toEqual([1, 2]);
    expect(entries[1].prevHash).toBe(entries[0].hash);

    const report = reloaded.audit.verifyAuditChain('t1');
    expect(report).toMatchObject({
      ok: true,
      entries: 2,
      appended: 2,
      dropped: 0,
      reason: null,
    });
    expect(report.head).toBe(entries[1].hash);
  });

  it('TC-AUD-16 an edited stored entry breaks the chain where it was changed', async () => {
    const { history } = await fresh();
    history.setAuditTableId('t1');
    history.recordCellEdit(edit());
    history.recordCellEdit(edit({ previous: 12, next: 14 }));

    const stored = JSON.parse(localStorage.getItem(AUDIT_KEY) ?? '{}') as {
      entries: Array<Record<string, unknown>>;
    };
    const changedId = stored.entries[0].id;
    stored.entries[0].next = 99;
    localStorage.setItem(AUDIT_KEY, JSON.stringify({ ...stored, version: 2 }));

    const reloaded = await fresh(false);
    const report = reloaded.audit.verifyAuditChain('t1');
    expect(report.ok).toBe(false);
    expect(report.reason).toBe('hash');
    expect(report.brokenAt).toBe(changedId);
    // The log still shows what is stored; verification is the warning.
    expect(reloaded.audit.getAuditEntries('t1')[0].next).toBe(99);
  });

  it('TC-AUD-17 removing the newest or a middle entry is detected', async () => {
    const { history } = await fresh();
    history.setAuditTableId('t1');
    history.recordCellEdit(edit());
    history.recordCellEdit(edit({ previous: 12, next: 14 }));
    history.recordCellEdit(edit({ previous: 14, next: 16 }));

    const stored = JSON.parse(localStorage.getItem(AUDIT_KEY) ?? '{}') as {
      entries: Array<Record<string, unknown>>;
      head?: string;
    };
    localStorage.setItem(
      AUDIT_KEY,
      JSON.stringify({ ...stored, entries: stored.entries.slice(0, 2) }),
    );
    let reloaded = await fresh(false);
    expect(reloaded.audit.verifyAuditChain('t1')).toMatchObject({
      ok: false,
      reason: 'head',
    });

    localStorage.setItem(
      AUDIT_KEY,
      JSON.stringify({
        ...stored,
        entries: [stored.entries[0], stored.entries[2]],
      }),
    );
    reloaded = await fresh(false);
    const report = reloaded.audit.verifyAuditChain('t1');
    expect(report.ok).toBe(false);
    expect(report.brokenAt).toBe(stored.entries[2].id);
    expect(report.reason).toBe('seq');
  });

  it('TC-AUD-18 adopts a log written before the chain existed', async () => {
    vi.resetModules();
    localStorage.clear();
    localStorage.setItem(
      AUDIT_KEY,
      JSON.stringify({
        version: 1,
        entries: [
          {
            id: 'a1',
            at: 1,
            actor: 'Dana',
            tableId: 't1',
            rowId: 't1-r1',
            rowLabel: 'Row',
            columnId: 'price',
            columnLabel: 'Price',
            previous: 1,
            next: 2,
            source: 'edit',
          },
        ],
      }),
    );
    const audit = await import('./auditLog');
    const entries = audit.getAuditEntries('t1');
    expect(entries[0]).toMatchObject({
      seq: 1,
      prevHash: '0'.repeat(64),
      actor: 'Dana',
    });
    expect(typeof entries[0].hash).toBe('string');
    expect(entries[0].hash).toHaveLength(64);
    expect(audit.verifyAuditChain('t1')).toMatchObject({ ok: true, entries: 1 });
  });

  it('TC-AUD-19 the cap keeps a verifiable chain after evictions', async () => {
    const { audit } = await fresh();
    audit.appendAudit(
      't1',
      Array.from({ length: audit.AUDIT_CAP + 3 }, (_value, index) => ({
        rowId: `t1-r${index}`,
        rowLabel: `Row ${index}`,
        columnId: 'price',
        columnLabel: 'Price',
        previous: index,
        next: index + 1,
        source: 'edit' as const,
      })),
    );

    const reloaded = await fresh(false);
    expect(reloaded.audit.verifyAuditChain('t1')).toMatchObject({
      ok: true,
      entries: reloaded.audit.AUDIT_CAP,
      dropped: 3,
    });
  });

  it('TC-AUD-20 a duplicated table gets its own re-sealed chain', async () => {
    const { audit, history } = await fresh();
    history.setAuditTableId('t1');
    history.recordCellEdit(edit());
    audit.copyAuditLog('t1', 't9');

    const copied = audit.getAuditEntries('t9');
    expect(copied[0]).toMatchObject({ seq: 1, prevHash: '0'.repeat(64), tableId: 't9' });
    expect(copied[0].hash).not.toBe(audit.getAuditEntries('t1')[0].hash);
    expect(audit.verifyAuditChain('t9')).toMatchObject({ ok: true, entries: 1 });
  });

  it('TC-AUD-21 seed entries do not claim the current user', async () => {
    const { audit } = await fresh();
    audit.setAuditActor('Dana');
    audit.appendAudit('t1', [
      {
        rowId: 't1-r1',
        rowLabel: 'Row',
        columnId: 'price',
        columnLabel: 'Price',
        previous: 1,
        next: 2,
        source: 'baseline',
        batch: 'Existing edits',
        at: 0,
      },
    ]);

    // The edit predates tracking; attributing it to Dana would be a false
    // identity claim inside an append-only record.
    expect(audit.getAuditEntries('t1')[0]).toMatchObject({
      actor: 'Unknown',
      actorId: 'unknown',
      at: 0,
    });
    expect(audit.verifyAuditChain('t1')).toMatchObject({ ok: true });
  });

  it('TC-AUD-11 a refresh reset records the replacement value', async () => {
    const { audit, history } = await fresh();
    history.setAuditTableId('t1');
    history.recordCellEdit(edit());
    history.resetOverridesForCells([
      {
        rowId: 't1-r1',
        columnId: 'price',
        next: 11,
        rowLabel: 'Cotton blend · 16 oz',
        columnLabel: 'RW price',
      },
    ]);

    const entries = audit.getAuditEntries('t1');
    expect(entries[entries.length - 1]).toMatchObject({
      source: 'refresh',
      previous: 12,
      next: 11,
    });
  });
});
