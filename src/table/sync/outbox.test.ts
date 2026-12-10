import { describe, expect, it, vi } from 'vitest';

const SYNC_KEY = 'variant-pricing-table.sync.v1:t1';

async function fresh() {
  vi.resetModules();
  localStorage.clear();
  const outbox = await import('./outbox');
  const audit = await import('../state/auditLog');
  const history = await import('../state/editHistory');
  return { outbox, audit, history };
}

function edit(overrides: Record<string, unknown> = {}) {
  return {
    rowId: 't1-r1',
    columnId: 'price',
    previous: 10,
    next: 12,
    rowLabel: 'Cotton blend',
    columnLabel: 'RW price',
    ...overrides,
  };
}

describe('sync outbox', () => {
  it('TC-SYNC-01 stays inert without a transport', async () => {
    const { outbox, audit, history } = await fresh();
    history.setAuditTableId('t1');
    history.recordCellEdit(edit());

    const status = outbox.getSyncStatus('t1');
    expect(status).toMatchObject({ pending: 0, transport: null });
    expect(localStorage.getItem(SYNC_KEY)).toBeNull();
    expect(audit.getAuditEntries('t1')).toHaveLength(1);
    await expect(outbox.flushSync('t1')).resolves.toMatchObject({
      sent: 0,
      error: 'No sync transport is configured.',
    });
  });

  it('TC-SYNC-02 queues appended entries and clears accepted ones', async () => {
    const { outbox, history } = await fresh();
    const pushed: string[][] = [];
    outbox.configureSyncTransport({
      name: 'pricing-sync',
      push: async ({ entries }) => {
        pushed.push(entries.map((entry) => entry.id));
        return { accepted: entries.map((entry) => entry.id) };
      },
    });

    history.setAuditTableId('t1');
    history.recordCellEdit(edit());
    history.recordCellEdit(edit({ previous: 12, next: 14 }));
    expect(outbox.getSyncStatus('t1')).toMatchObject({
      pending: 2,
      transport: 'pricing-sync',
    });
    expect(localStorage.getItem(SYNC_KEY)).toContain('"version":1');

    const result = await outbox.flushSync('t1');
    expect(result).toEqual({ sent: 2, pending: 0, error: null });
    expect(pushed[0]).toHaveLength(2);
    expect(outbox.getSyncStatus('t1').lastSyncedAt).toBeGreaterThan(0);
  });

  it('TC-SYNC-03 keeps entries the server did not accept', async () => {
    const { outbox, history } = await fresh();
    outbox.configureSyncTransport({
      name: 'pricing-sync',
      push: async ({ entries }) => ({ accepted: [entries[0].id] }),
    });
    history.setAuditTableId('t1');
    history.recordCellEdit(edit());
    history.recordCellEdit(edit({ rowId: 't1-r2' }));

    const result = await outbox.flushSync('t1');
    expect(result).toMatchObject({ sent: 1, pending: 1 });
    expect(outbox.getSyncStatus('t1').pending).toBe(1);
  });

  it('TC-SYNC-04 a failed push keeps the queue and records the error', async () => {
    const { outbox, history } = await fresh();
    outbox.configureSyncTransport({
      name: 'pricing-sync',
      push: async () => {
        throw new Error('offline');
      },
    });
    history.setAuditTableId('t1');
    history.recordCellEdit(edit());

    await expect(outbox.flushSync('t1')).resolves.toMatchObject({
      sent: 0,
      pending: 1,
      error: 'offline',
    });
    expect(outbox.getSyncStatus('t1')).toMatchObject({
      pending: 1,
      lastError: 'offline',
    });
    expect(localStorage.getItem(SYNC_KEY)).toContain('offline');
  });

  it('TC-SYNC-05 the queue survives a reload', async () => {
    const { outbox, history } = await fresh();
    outbox.configureSyncTransport({
      name: 'pricing-sync',
      push: async () => ({ accepted: [] }),
    });
    history.setAuditTableId('t1');
    history.recordCellEdit(edit());

    const reloaded = await freshReload();
    expect(reloaded.outbox.getSyncStatus('t1').pending).toBe(1);
    reloaded.outbox.clearSyncQueue('t1');
    expect(localStorage.getItem(SYNC_KEY)).toBeNull();
  });

  it('TC-SYNC-07 clearing the log drops its unsent entries', async () => {
    const { outbox, audit, history } = await fresh();
    outbox.configureSyncTransport({
      name: 'pricing-sync',
      push: async () => ({ accepted: [] }),
    });
    history.setAuditTableId('t1');
    history.recordCellEdit(edit());
    expect(outbox.getSyncStatus('t1').pending).toBe(1);

    // Otherwise a configured transport would upload the history just cleared.
    audit.clearAuditLog('t1');
    expect(outbox.getSyncStatus('t1')).toMatchObject({ pending: 0 });
    expect(localStorage.getItem(SYNC_KEY)).toBeNull();
  });

  it('TC-SYNC-06 clearing a table removes its stored queue', async () => {
    const { outbox, history } = await fresh();
    outbox.configureSyncTransport({
      name: 'pricing-sync',
      push: async () => ({ accepted: [] }),
    });
    history.setAuditTableId('t1');
    history.recordCellEdit(edit());
    outbox.clearSyncQueue('t1');
    expect(outbox.getSyncStatus('t1')).toMatchObject({ pending: 0 });
  });
});

/** Fresh module state, keeping what the previous test wrote to storage. */
async function freshReload() {
  vi.resetModules();
  return { outbox: await import('./outbox') };
}
