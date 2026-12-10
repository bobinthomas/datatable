import { describe, expect, it, vi } from 'vitest';

const LEGACY_ACTOR_KEY = 'variant-pricing-table.audit-actor.v1';

async function fresh() {
  vi.resetModules();
  localStorage.clear();
  const identity = await import('./identity');
  const audit = await import('../state/auditLog');
  const history = await import('../state/editHistory');
  return { identity, audit, history };
}

function edit() {
  return {
    rowId: 't1-r1',
    columnId: 'price',
    previous: 10,
    next: 12,
    rowLabel: 'Cotton blend',
    columnLabel: 'RW price',
  };
}

describe('table identity', () => {
  it('TC-IDN-01 defaults to a local, unverified label', async () => {
    const { identity } = await fresh();
    expect(identity.getIdentity()).toEqual({
      id: 'local',
      label: 'Local user',
      verified: false,
    });
  });

  it('TC-IDN-02 adopts the pre-identity display name once', async () => {
    vi.resetModules();
    localStorage.clear();
    localStorage.setItem(LEGACY_ACTOR_KEY, '  Dana  ');
    const identity = await import('./identity');
    expect(identity.getIdentity()).toMatchObject({
      label: 'Dana',
      verified: false,
    });
  });

  it('TC-IDN-03 stamps the identity id and label on new entries', async () => {
    const { identity, audit, history } = await fresh();
    identity.setLocalDisplayName('Dana');
    history.setAuditTableId('t1');
    history.recordCellEdit(edit());

    const entry = audit.getAuditEntries('t1')[0];
    expect(entry.actor).toBe('Dana');
    expect(entry.actorId).toBe('local');
  });

  it('TC-IDN-04 a session provider supplies a verified id and label', async () => {
    const { identity, audit, history } = await fresh();
    identity.configureIdentityProvider({
      get: () => ({ id: 'usr_42', label: 'Dana Whitfield', verified: true }),
    });
    expect(identity.getIdentity()).toEqual({
      id: 'usr_42',
      label: 'Dana Whitfield',
      verified: true,
    });

    history.setAuditTableId('t1');
    history.recordCellEdit(edit());
    const entry = audit.getAuditEntries('t1')[0];
    expect(entry).toMatchObject({ actor: 'Dana Whitfield', actorId: 'usr_42' });

    // A local rename no longer changes the stamped identity.
    identity.setLocalDisplayName('Someone else');
    expect(identity.getIdentity().label).toBe('Dana Whitfield');
    identity.configureIdentityProvider(null);
    expect(identity.getIdentity()).toMatchObject({ id: 'local', verified: false });
  });

  it('TC-IDN-05 a broken provider falls back to the local identity', async () => {
    const { identity } = await fresh();
    identity.setLocalDisplayName('Dana');
    identity.configureIdentityProvider({
      get: () => {
        throw new Error('no session');
      },
    });
    expect(identity.getIdentity()).toEqual({
      id: 'local',
      label: 'Dana',
      verified: false,
    });

    identity.configureIdentityProvider({
      get: () => ({ id: '', label: '', verified: true }),
    });
    expect(identity.getIdentity()).toEqual({
      id: 'local',
      label: 'Dana',
      verified: false,
    });
  });

  it('TC-IDN-07 keeps an opaque session id intact', async () => {
    const { identity, audit, history } = await fresh();
    // Real OIDC subjects are not slugs; rejecting them would silently stamp
    // a signed-in user's entries as local.
    identity.configureIdentityProvider({
      get: () => ({
        id: 'google-oauth2|1029384756',
        label: 'Dana Whitfield',
        verified: true,
      }),
    });
    expect(identity.getIdentity().id).toBe('google-oauth2|1029384756');

    history.setAuditTableId('t1');
    history.recordCellEdit(edit());
    expect(audit.getAuditEntries('t1')[0]).toMatchObject({
      actor: 'Dana Whitfield',
      actorId: 'google-oauth2|1029384756',
    });
  });

  it('TC-IDN-06 a local name is trimmed, capped and clearable', async () => {
    const { identity } = await fresh();
    identity.setLocalDisplayName('   ');
    expect(identity.getIdentity().label).toBe('Local user');

    identity.setLocalDisplayName(`  Dana${'x'.repeat(200)}  `);
    expect(identity.getIdentity().label).toHaveLength(80);

    identity.setLocalDisplayName('Dana');
    expect(localStorage.getItem('variant-pricing-table.identity.v1')).toBe('Dana');
    identity.setLocalDisplayName('');
    expect(localStorage.getItem('variant-pricing-table.identity.v1')).toBeNull();
  });
});
