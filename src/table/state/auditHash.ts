/**
 * Tamper-evident hashing for the change log.
 *
 * Each entry stores the hash of the entry before it, so editing a recorded
 * value, reordering entries or deleting one in the middle breaks the chain and
 * `verifyAuditChain` can name the first entry that no longer matches.
 *
 * The hash is SHA-256 over a fixed field order. It is dependency-free (no
 * `crypto.subtle`, which jsdom lacks and which would make the log async) and
 * deterministic across browsers, so an exported log can be re-verified later.
 *
 * What it is not: a signature. Whoever can rewrite `localStorage` can also
 * recompute the chain, and removing the newest entries is only caught because
 * the stored head is kept beside the list. Anchoring the head outside the
 * browser is the server half of roadmap item 27.
 */

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const H0 = [
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c,
  0x1f83d9ab, 0x5be0cd19,
];

const rotr = (value: number, bits: number): number =>
  (value >>> bits) | (value << (32 - bits));

/** UTF-8 bytes, written by hand so the hash never depends on TextEncoder. */
function utf8(text: string): Uint8Array {
  const bytes: number[] = [];
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      bytes.push(
        0xe0 | (code >> 12),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    }
  }
  return Uint8Array.from(bytes);
}

/** Lower-case hex SHA-256 of a UTF-8 string. */
export function sha256Hex(text: string): string {
  const data = utf8(text);
  const bits = data.length * 8;
  const padded = new Uint8Array(((data.length + 9 + 63) >> 6) << 6);
  padded.set(data);
  padded[data.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor(bits / 0x100000000));
  view.setUint32(padded.length - 4, bits >>> 0);

  const h = Uint32Array.from(H0);
  const w = new Uint32Array(64);

  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let index = 0; index < 16; index += 1) {
      w[index] = view.getUint32(offset + index * 4);
    }
    for (let index = 16; index < 64; index += 1) {
      const x = w[index - 15];
      const y = w[index - 2];
      const s0 = rotr(x, 7) ^ rotr(x, 18) ^ (x >>> 3);
      const s1 = rotr(y, 17) ^ rotr(y, 19) ^ (y >>> 10);
      w[index] = (w[index - 16] + s0 + w[index - 7] + s1) >>> 0;
    }

    let a = h[0];
    let b = h[1];
    let c = h[2];
    let d = h[3];
    let e = h[4];
    let f = h[5];
    let g = h[6];
    let hh = h[7];

    for (let index = 0; index < 64; index += 1) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const choose = (e & f) ^ (~e & g);
      const temp1 = (hh + s1 + choose + K[index] + w[index]) >>> 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const majority = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (s0 + majority) >>> 0;
      hh = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h[0] = (h[0] + a) >>> 0;
    h[1] = (h[1] + b) >>> 0;
    h[2] = (h[2] + c) >>> 0;
    h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0;
    h[5] = (h[5] + f) >>> 0;
    h[6] = (h[6] + g) >>> 0;
    h[7] = (h[7] + hh) >>> 0;
  }

  return Array.from(h, (word) => word.toString(16).padStart(8, '0')).join('');
}

/** Hash of an empty log; the first entry chains onto it. */
export const AUDIT_CHAIN_GENESIS = '0'.repeat(64);

/** The fields a hash covers, in the order it covers them. */
export interface ChainedAuditFields {
  seq?: number;
  at: number;
  actor?: string;
  actorId?: string;
  tableId: string;
  rowId: string;
  rowLabel: string;
  columnId: string;
  columnLabel: string;
  previous: unknown;
  next: unknown;
  source: string;
  batch?: string;
  provenance?: {
    file?: string;
    fileKey?: string;
    tableKey?: string;
    fileRows?: number;
    rows?: number;
    addedRows?: number;
    newColumns?: number;
  };
}

/**
 * Deterministic text of one entry. Arrays rather than objects, so key order
 * can never change the hash, and a missing field is an explicit `null`.
 */
export function auditPayload(entry: ChainedAuditFields): string {
  const provenance = entry.provenance;
  return JSON.stringify([
    entry.seq ?? 0,
    entry.at,
    entry.actorId ?? '',
    entry.actor ?? '',
    entry.tableId,
    entry.rowId,
    entry.rowLabel,
    entry.columnId,
    entry.columnLabel,
    entry.previous ?? null,
    entry.next ?? null,
    entry.source,
    entry.batch ?? null,
    [
      provenance?.file ?? null,
      provenance?.fileKey ?? null,
      provenance?.tableKey ?? null,
      provenance?.fileRows ?? null,
      provenance?.rows ?? null,
      provenance?.addedRows ?? null,
      provenance?.newColumns ?? null,
    ],
  ]);
}

/** SHA-256 of `previousHash`, a separator and the entry's canonical fields. */
export function hashAuditEntry(
  previousHash: string,
  entry: ChainedAuditFields,
): string {
  return sha256Hex(`${previousHash}\n${auditPayload(entry)}`);
}
