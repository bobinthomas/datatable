import { describe, expect, it } from 'vitest';
import {
  AUDIT_CHAIN_GENESIS,
  auditPayload,
  hashAuditEntry,
  sha256Hex,
} from './auditHash';

const entry = {
  seq: 1,
  at: 1_700_000_000_000,
  actorId: 'local',
  actor: 'Local user',
  tableId: 't1',
  rowId: 't1-r1',
  rowLabel: 'Cotton blend',
  columnId: 'price',
  columnLabel: 'RW price',
  previous: 10,
  next: 12,
  source: 'edit',
};

describe('audit hashing', () => {
  it('TC-HASH-01 matches the published SHA-256 vectors', () => {
    expect(sha256Hex('')).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(sha256Hex('The quick brown fox jumps over the lazy dog')).toBe(
      'd7a8fbb307d7809469ca9abcb0082e4f8d5651e46d3cdb762d02d0bf37c9e592',
    );
  });

  it('TC-HASH-02 hashes long and non-ASCII text correctly', () => {
    // Vectors produced by Node's crypto for the same UTF-8 bytes, so the
    // hand-written encoder is checked against an independent implementation.
    const vectors: Array<[string, string]> = [
      [
        'héllo ☃',
        'c3a3e84b30327c8e3f04a788d8b68da3fd94c22353c5a30e3fe6ca7ebde3ab3f',
      ],
      [
        '多字节 – 数据',
        '477ffe7781b14d913cf10213cf0e02e8bb3e2aff490f92ee1c7c6bdc17cb3128',
      ],
      [
        '😀 emoji pair',
        'd278f21040826eeab670eb808c03c71e2d3d517c55ac9bcfcb2f72084a31e3c3',
      ],
      [
        'x'.repeat(1000),
        '44f8354494a5ba03ba1792a8d3e9c534c47a9181980fde7a3f44b06ef2ae7c7f',
      ],
      // Padding boundaries: 55 bytes, 56 bytes and exactly one block.
      [
        'a'.repeat(55),
        '9f4390f8d30c2dd92ec9f095b65e2b9ae9b0a925a5258e241c9f1e910f734318',
      ],
      [
        'b'.repeat(56),
        'a5fc6e203a4c2b657d0d153885932414b2ffc6a93f0f8bf8b3183315e5a7212c',
      ],
      [
        'c'.repeat(64),
        '52b6419d27bd7f547cee3b92f8c17a908b8a49601ecbec161e5030de1dfe9e0a',
      ],
    ];
    for (const [text, expected] of vectors) {
      expect(sha256Hex(text)).toBe(expected);
    }
  });

  it('TC-HASH-03 the payload covers every recorded field', () => {
    const baseline = auditPayload(entry);
    expect(auditPayload({ ...entry })).toBe(baseline);
    const changes = [
      { seq: 2 },
      { at: entry.at + 1 },
      { actorId: 'usr_2' },
      { actor: 'Dana' },
      { tableId: 't2' },
      { rowId: 't1-r2' },
      { rowLabel: 'Other row' },
      { columnId: 'cost' },
      { columnLabel: 'Cost' },
      { previous: 9 },
      { next: 13 },
      { source: 'bulk' },
      { batch: 'Prices +5%' },
      { provenance: { file: 'a.csv' } },
    ];
    for (const change of changes) {
      expect(auditPayload({ ...entry, ...change })).not.toBe(baseline);
    }
  });

  it('TC-HASH-04 the previous hash is part of the result', () => {
    expect(hashAuditEntry(AUDIT_CHAIN_GENESIS, entry)).toBe(
      sha256Hex(`${AUDIT_CHAIN_GENESIS}\n${auditPayload(entry)}`),
    );
    expect(hashAuditEntry(AUDIT_CHAIN_GENESIS, entry)).not.toBe(
      hashAuditEntry('f'.repeat(64), entry),
    );
    expect(AUDIT_CHAIN_GENESIS).toHaveLength(64);
  });
});
