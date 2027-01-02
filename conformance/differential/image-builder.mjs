// A V5 image writer that is independent of every runtime under test and that
// does not refuse bad input. Digests, segment headers and superblocks are
// recomputed after each mutation, so a mutated image reaches the decoder
// instead of stopping at the first checksum.
import { createHash } from 'node:crypto';

export class Raw {
  constructor(bytes) {
    this.bytes = Buffer.from(bytes);
  }
}
/** Map entries written in the given order, duplicates included. */
export class Pairs {
  constructor(entries) {
    this.entries = entries;
  }
}

export function head(major, value, width = 0) {
  const n = BigInt(value);
  const size =
    width ||
    (n < 24n
      ? 0
      : n <= 0xffn
        ? 1
        : n <= 0xffffn
          ? 2
          : n <= 0xffffffffn
            ? 4
            : 8);
  if (size === 0) return Buffer.from([(major << 5) | Number(n)]);
  const out = Buffer.alloc(1 + size);
  out[0] = (major << 5) | { 1: 24, 2: 25, 4: 26, 8: 27 }[size];
  let rest = n;
  for (let i = size; i >= 1; i -= 1) {
    out[i] = Number(rest & 0xffn);
    rest >>= 8n;
  }
  return out;
}

export function encode(value) {
  if (value instanceof Raw) return value.bytes;
  if (value === null) return Buffer.from([0xf6]);
  if (value === true) return Buffer.from([0xf5]);
  if (value === false) return Buffer.from([0xf4]);
  if (typeof value === 'number' || typeof value === 'bigint') {
    const n = BigInt(value);
    return n >= 0n ? head(0, n) : head(1, -1n - n);
  }
  if (typeof value === 'string') {
    const bytes = Buffer.from(value, 'utf8');
    return Buffer.concat([head(3, bytes.length), bytes]);
  }
  if (value instanceof Uint8Array)
    return Buffer.concat([head(2, value.length), value]);
  if (Array.isArray(value))
    return Buffer.concat([head(4, value.length), ...value.map(encode)]);
  const entries =
    value instanceof Pairs
      ? value.entries
      : Object.entries(value).sort(([a], [b]) =>
          Buffer.compare(Buffer.from(a), Buffer.from(b))
        );
  return Buffer.concat([
    head(5, entries.length),
    ...entries.flatMap(([key, item]) => [encode(key), encode(item)]),
  ]);
}

export function sha256(bytes) {
  return createHash('sha256').update(bytes).digest();
}
export function rawDigest(domain, payload) {
  return sha256(Buffer.concat([Buffer.from(`knolo:${domain}:v1\0`), payload]));
}
export function digest(domain, payload) {
  return `sha256-${rawDigest(domain, payload).toString('hex')}`;
}
export function segment({
  kind,
  payload,
  schema = 1,
  flags = 0,
  digest: value,
}) {
  const header = Buffer.alloc(48);
  header.write('KSEG', 0, 'latin1');
  header[4] = kind;
  header[5] = schema;
  header.writeUInt16LE(flags, 6);
  header.writeBigUInt64LE(BigInt(payload.length), 8);
  (value ?? rawDigest('segment', payload)).copy(header, 16);
  return Buffer.concat([header, payload]);
}
function superblock({ generation, offset, length, commit, state, broken }) {
  const out = Buffer.alloc(128);
  out.write('KNLOSB1\0', 0, 'latin1');
  out.writeBigUInt64LE(BigInt(generation), 8);
  out.writeBigUInt64LE(BigInt(offset), 16);
  out.writeBigUInt64LE(BigInt(length), 24);
  commit.copy(out, 32);
  state.copy(out, 64);
  rawDigest('superblock', out.subarray(0, 96)).copy(out, 96);
  if (broken) out[100] ^= 1;
  return out;
}

const ZERO = `sha256-${'00'.repeat(32)}`;
export const HEADER_BYTES = 272;

/** Seal a spec into image bytes. Every digest is computed from what is written. */
export function sealImage(spec) {
  const objects = spec.objects.map((object) => {
    const id =
      object.id ??
      digest(
        'object',
        encode({ kind: object.kind, bytes: object.bytes, meta: object.meta })
      );
    return {
      id,
      kind: object.kind,
      bytes: object.bytes,
      meta: object.meta,
      ...object.extra,
    };
  });
  const events = (spec.events ?? []).map((event) => {
    const { extra, id, ...body } = event;
    return { ...body, id: id ?? digest('event', encode(body)), ...extra };
  });
  const objectPayload = spec.objectPayload ?? encode(objects);
  const eventPayload = spec.eventPayload ?? encode(events);
  const objectSegment = segment({
    kind: 1,
    payload: objectPayload,
    ...spec.objectSegment,
  });
  const eventSegment = segment({
    kind: 2,
    payload: eventPayload,
    ...spec.eventSegment,
  });
  const commit = {
    version: 1,
    parents: [],
    transactionRoot: ZERO,
    objectRoot: digest(
      'object-root',
      encode(objects.map((object) => object.id))
    ),
    eventRoot: digest('event-root', encode(events.map((event) => event.id))),
    views: {},
    schemaRoot: ZERO,
    policyRoot: ZERO,
    runtimeContract: ZERO,
    sequence: 1,
    actor: 'fuzz',
    objectSegmentDigest: `sha256-${objectSegment.subarray(16, 48).toString('hex')}`,
    eventSegmentDigest: `sha256-${eventSegment.subarray(16, 48).toString('hex')}`,
    ...spec.commit,
  };
  for (const key of spec.dropCommit ?? []) delete commit[key];
  const commitPayload = encode(commit);
  const commitSegment = segment({
    kind: 3,
    payload: commitPayload,
    ...spec.commitSegment,
  });
  const commitRaw = rawDigest('commit', commitPayload);
  const stateRaw = rawDigest('state', commitRaw);

  const parts = {
    object: objectSegment,
    event: eventSegment,
    commit: commitSegment,
  };
  const order = spec.order ?? ['object', 'event', 'commit'];
  const body = [];
  let offset = HEADER_BYTES;
  let commitOffset = HEADER_BYTES;
  for (const entry of order) {
    const bytes = typeof entry === 'string' ? parts[entry] : segment(entry);
    if (entry === 'commit') commitOffset = offset;
    body.push(bytes);
    offset += bytes.length;
  }
  if (spec.trailing) body.push(spec.trailing);

  const header = Buffer.alloc(16);
  header.write('KNLOV5\0\0', 0, 'latin1');
  header.writeUInt16LE(spec.header?.version ?? 5, 8);
  header.writeUInt16LE(spec.header?.reserved ?? 0, 10);
  header.writeUInt16LE(spec.header?.superblockSize ?? 128, 12);
  header.writeUInt16LE(spec.header?.flags ?? 0, 14);
  const blocks = [spec.a ?? {}, spec.b ?? {}].map((block, index) =>
    superblock({
      generation: 1 + index,
      offset: commitOffset,
      length: commitSegment.length,
      commit: commitRaw,
      state: stateRaw,
      ...block,
    })
  );
  return Buffer.concat([header, ...blocks, ...body]);
}
