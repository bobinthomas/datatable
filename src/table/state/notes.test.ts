import { describe, expect, it, vi } from 'vitest';
import type { AuditEntry } from './auditLog';

/** Fresh module state, so each case starts from an empty note store. */
async function fresh(clear = true) {
  vi.resetModules();
  if (clear) localStorage.clear();
  const notes = await import('./notes');
  return notes;
}

function entry(overrides: Partial<AuditEntry> = {}): AuditEntry {
  return {
    id: 'a1',
    at: 1_700_000_000_000,
    actor: 'Local user',
    tableId: 't1',
    rowId: 't1-r1',
    rowLabel: 'Cotton blend · 16 oz',
    columnId: 'price',
    columnLabel: 'Price',
    previous: 10,
    next: 9,
    source: 'bulk',
    batch: 'Global adjustment: Price -10%',
    ...overrides,
  };
}

describe('decision notes', () => {
  it('TC-NOTE-01 cleans a note: trims, collapses breaks and caps the length', async () => {
    const notes = await fresh();
    expect(notes.cleanNote('  vendor   raised\ncost  ')).toBe(
      'vendor raised cost',
    );
    expect(notes.cleanNote('   ')).toBe('');
    expect(notes.cleanNote('x'.repeat(notes.NOTE_MAX + 20))).toHaveLength(
      notes.NOTE_MAX,
    );
  });

  it('TC-NOTE-02 stores a note per table and clears it with blank text', async () => {
    const notes = await fresh();
    notes.setTableNote('t1', 'row', 't1-r1', 'Matches the competitor pack');
    expect(notes.getTableNotes('t1').row['t1-r1']).toMatchObject({
      text: 'Matches the competitor pack',
      actor: 'Local user',
    });
    expect(notes.getTableNotes('t2').row).toEqual({});

    // A blank write is a removal, not an empty note.
    notes.setTableNote('t1', 'row', 't1-r1', '  ');
    expect(notes.getTableNotes('t1').row['t1-r1']).toBeUndefined();

    notes.setTableNote('t1', 'batch', '1000:Prices', 'Vendor raised cost');
    const reloaded = await fresh(false);
    expect(reloaded.getTableNotes('t1')).toMatchObject({
      batch: { '1000:Prices': { text: 'Vendor raised cost' } },
    });
  });

  it('TC-NOTE-03 resolves a batch note, a single-change note and a row note', async () => {
    const notes = await fresh();
    const batch = entry();
    notes.setTableNote(
      't1',
      'batch',
      `${batch.at}:${batch.batch}`,
      'Vendor raised cost',
    );
    expect(notes.noteForEntry(notes.getTableNotes('t1'), batch)?.text).toBe(
      'Vendor raised cost',
    );

    // A note on the single change wins over its batch's note.
    notes.setTableNote('t1', 'entry', batch.id, 'Typo fix');
    expect(notes.noteForEntry(notes.getTableNotes('t1'), batch)?.text).toBe(
      'Typo fix',
    );

    notes.setTableNote('t1', 'row', batch.rowId, 'Watch this SKU');
    expect(notes.noteForRow(notes.getTableNotes('t1'), batch.rowId)?.text).toBe(
      'Watch this SKU',
    );
    // An unbatched edit has no batch note to fall back to.
    expect(
      notes.noteForEntry(notes.getTableNotes('t1'), entry({ id: 'a2', batch: undefined })),
    ).toBeUndefined();
  });

  it('TC-NOTE-04 drops malformed stored notes instead of rendering them', async () => {
    const notes = await fresh();
    const parsed = notes.parseTableNotes({
      batch: { ok: { text: ' fine ', at: 5, actor: 'A' }, bad: { text: '   ' } },
      entry: { nope: 'not an object' },
      row: { 't1-r1': { text: 7 } },
    });
    expect(parsed.batch).toEqual({
      ok: { text: 'fine', at: 5, actor: 'A' },
    });
    expect(parsed.entry).toEqual({});
    expect(parsed.row).toEqual({});
    expect(notes.parseTableNotes(null)).toEqual({
      batch: {},
      entry: {},
      row: {},
    });
  });

  it('TC-NOTE-05 remaps row notes onto a duplicated table', async () => {
    const notes = await fresh();
    notes.setTableNote('t1', 'row', 't1-r1', 'Keep this price');
    notes.setTableNote('t1', 'batch', '1000:Prices', 'Vendor raised cost');
    notes.copyTableNotes('t1', 't9');

    const copy = notes.getTableNotes('t9');
    expect(copy.row['t9-r1']?.text).toBe('Keep this price');
    expect(copy.row['t1-r1']).toBeUndefined();
    // Batch keys do not contain table ids, so they carry over as they are.
    expect(copy.batch['1000:Prices']?.text).toBe('Vendor raised cost');
  });

  it('TC-NOTE-07 a deleted row loses its note, a duplicated row keeps it', async () => {
    const notes = await fresh();
    notes.setTableNote('t1', 'row', 't1-r1', 'Watch this SKU');
    notes.setTableNote('t1', 'row', 't1-r2', 'Clearance');

    // Duplicate r1 to r9: the copy carries the note, the source keeps it.
    notes.copyRowNote('t1', 't1-r1', 't1-r9');
    expect(notes.getTableNotes('t1').row['t1-r9']?.text).toBe('Watch this SKU');
    expect(notes.getTableNotes('t1').row['t1-r1']?.text).toBe('Watch this SKU');

    // Delete r1 and r9: their notes go, and come back on undo.
    const removed = notes.dropRowNotes('t1', ['t1-r1', 't1-r9']);
    expect(Object.keys(removed).sort()).toEqual(['t1-r1', 't1-r9']);
    expect(notes.getTableNotes('t1').row['t1-r1']).toBeUndefined();
    expect(notes.getTableNotes('t1').row['t1-r9']).toBeUndefined();
    // A row with no note leaves nothing to restore.
    expect(notes.dropRowNotes('t1', ['t1-r3'])).toEqual({});
    expect(notes.getTableNotes('t1').row['t1-r2']?.text).toBe('Clearance');

    notes.mergeRowNotes('t1', removed);
    expect(notes.getTableNotes('t1').row['t1-r1']?.text).toBe('Watch this SKU');
  });

  it('TC-NOTE-06 clearing the log drops its notes but keeps row notes', async () => {
    const notes = await fresh();
    notes.setTableNote('t1', 'batch', '1000:Prices', 'Vendor raised cost');
    notes.setTableNote('t1', 'entry', 'a1', 'Typo fix');
    notes.setTableNote('t1', 'row', 't1-r1', 'Watch this SKU');

    notes.clearAuditNotes('t1');
    const kept = notes.getTableNotes('t1');
    expect(kept.batch).toEqual({});
    expect(kept.entry).toEqual({});
    expect(kept.row['t1-r1']?.text).toBe('Watch this SKU');

    notes.clearTableNotes('t1');
    expect(notes.getTableNotes('t1').row).toEqual({});
  });
});
