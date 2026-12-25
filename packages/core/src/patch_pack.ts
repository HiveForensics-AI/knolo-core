import { withPatchOpReason } from './patch_op_problem.js';
import { createPackFingerprint } from './semantic/sidecar.js';
import { getTextDecoder, getTextEncoder } from './utils/utf8.js';
import type { BuildInputDoc } from './builder.js';
import type { Pack } from './pack.runtime.js';
import { replayPatchOps, type LivePack } from './live.js';

/** A complete replacement for one stable-id document in a patch stream. */
export type PatchUpsertV1 = {
  op: 'upsert';
  id: string;
  doc: BuildInputDoc & { id: string };
  ts: number;
  actor: string;
};

/** A tombstone for one stable-id document in a patch stream. */
export type PatchRemoveV1 = {
  op: 'remove';
  id: string;
  ts: number;
  actor: string;
};

export type PatchOpV1 = PatchUpsertV1 | PatchRemoveV1;

export type PatchPackV1 = {
  version: 1;
  baseFingerprint: string;
  ops: PatchOpV1[];
};

export type PatchPack = PatchPackV1;

const typedArrayToStringTag = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const typedArrayByteLength = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  'byteLength'
)?.get;
const typedArrayByteOffset = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  'byteOffset'
)?.get;
const typedArrayBuffer = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  'buffer'
)?.get;
const arrayBufferByteLength = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const arrayBufferDetached = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const sharedArrayBufferByteLength =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;

function slotReader(
  type: { prototype: object } | undefined,
  key: string
): Function | undefined {
  const field = type && Object.getOwnPropertyDescriptor(type.prototype, key);
  return field?.get ?? field?.value;
}

const noop = (): void => {};

function readsSlot(reader: Function, value: object): boolean {
  try {
    Reflect.apply(reader, value, [noop, noop]);
    return true;
  } catch {
    return false;
  }
}

// Each of these throws unless the value is that built-in, whatever its
// prototype is. The filter drops the Promise of React Native: its `then`
// accepts every object.
const builtinSlotReaders = [
  slotReader(Map, 'size'),
  slotReader(Set, 'size'),
  slotReader(WeakMap, 'has'),
  slotReader(WeakSet, 'has'),
  slotReader(Promise, 'then'),
  slotReader(ArrayBuffer, 'byteLength'),
  sharedArrayBufferByteLength,
  slotReader(Symbol, 'valueOf'),
  slotReader(typeof BigInt === 'function' ? BigInt : undefined, 'valueOf'),
  slotReader(typeof WeakRef === 'function' ? WeakRef : undefined, 'deref'),
  slotReader(
    typeof FinalizationRegistry === 'function'
      ? FinalizationRegistry
      : undefined,
    'unregister'
  ),
].filter(
  (reader): reader is Function =>
    typeof reader === 'function' && !readsSlot(reader, {})
);

function isBuiltin(value: object): boolean {
  return (
    Symbol.toStringTag in value ||
    // Without a tag this names Date, RegExp, Error, and the boxed primitives.
    Object.prototype.toString.call(value) !== '[object Object]' ||
    ArrayBuffer.isView(value) ||
    builtinSlotReaders.some((reader) => readsSlot(reader, value))
  );
}

// A record may be an instance of an application class (an ORM row, a parsed
// page) or come from another realm, as in LivePack. Only its own fields are
// read, so the prototype does not matter.
function isRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    return (
      Object.getPrototypeOf(value) === Object.prototype || !isBuiltin(value)
    );
  } catch {
    return false; // A revoked Proxy.
  }
}

function readOwnField(record: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

function snapshotDenseArray(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value)) {
    throw new Error(`${label} must be an array.`);
  }
  const len = value.length;
  const out: unknown[] = new Array(len);
  for (let i = 0; i < len; i++) {
    if (!Object.prototype.hasOwnProperty.call(value, i)) {
      throw new Error(`${label} must not be sparse.`);
    }
    out[i] = value[i];
  }
  return out;
}

function snapshotUint8Array(data: unknown): Uint8Array {
  if (!data || typeof data !== 'object' || !typedArrayToStringTag) {
    throw new Error('Invalid patch pack payload: expected Uint8Array.');
  }
  let tag: unknown;
  try {
    tag = typedArrayToStringTag.call(data);
  } catch {
    throw new Error('Invalid patch pack payload: expected Uint8Array.');
  }
  if (tag !== 'Uint8Array') {
    throw new Error('Invalid patch pack payload: expected Uint8Array.');
  }
  try {
    const byteLength = typedArrayByteLength!.call(data) as number;
    const byteOffset = typedArrayByteOffset!.call(data) as number;
    const buffer = typedArrayBuffer!.call(data) as ArrayBufferLike;
    const isShared =
      typeof SharedArrayBuffer === 'function' &&
      buffer instanceof SharedArrayBuffer;
    if (!isShared && arrayBufferDetached?.call(buffer) === true) {
      throw new Error('detached');
    }
    const backingLength = isShared
      ? (sharedArrayBufferByteLength!.call(buffer) as number)
      : (arrayBufferByteLength!.call(buffer) as number);
    if (byteOffset + byteLength > backingLength) {
      throw new Error('detached');
    }
    return Uint8Array.prototype.slice.call(
      new Uint8Array(buffer, byteOffset, byteLength)
    );
  } catch {
    throw new Error(
      'Invalid patch pack payload: detached or invalid Uint8Array.'
    );
  }
}

export function createPatchPack(
  base: Pick<Pack, 'blocks' | 'docIds' | 'meta'>,
  ops: PatchOpV1[] = []
): PatchPack {
  const pack = {
    version: 1 as const,
    baseFingerprint: createPackFingerprint(base),
    ops,
  };
  return normalizePatchPack(pack);
}

export function appendPatch(pack: PatchPack, op: PatchOpV1): PatchPack {
  const current = normalizePatchPack(pack);
  const nextOp = withPatchOpReason(op, 'op', () => normalizePatchOp(op));
  return {
    version: 1,
    baseFingerprint: current.baseFingerprint,
    ops: [...current.ops, nextOp].sort(comparePatchOps),
  };
}

export function mergePatchPacks(a: PatchPack, b: PatchPack): PatchPack {
  const left = normalizePatchPack(a);
  const right = normalizePatchPack(b);
  if (left.baseFingerprint !== right.baseFingerprint) {
    throw new Error(
      `Cannot merge patch packs for different bases: ${left.baseFingerprint} != ${right.baseFingerprint}.`
    );
  }
  return {
    version: 1,
    baseFingerprint: left.baseFingerprint,
    ops: [...left.ops, ...right.ops].sort(comparePatchOps),
  };
}

export function serializePatchPack(pack: PatchPack): Uint8Array {
  return getTextEncoder().encode(JSON.stringify(normalizePatchPack(pack)));
}

export function deserializePatchPack(data: Uint8Array): PatchPack {
  const bytes = snapshotUint8Array(data);
  let parsed: unknown;
  try {
    parsed = JSON.parse(getTextDecoder().decode(bytes));
  } catch {
    throw new Error('Invalid patch pack payload.');
  }
  return normalizePatchPack(parsed);
}

/** Replay an append-only patch stream into a LivePack over the supplied base. */
export async function applyPatchPack(
  base: Pack,
  patch: PatchPack
): Promise<LivePack> {
  const normalized = normalizePatchPack(patch);
  const expected = createPackFingerprint(base);
  if (normalized.baseFingerprint !== expected) {
    throw new Error(
      `Patch pack base fingerprint mismatch: expected ${expected}, got ${normalized.baseFingerprint}.`
    );
  }

  return replayPatchOps(base, normalized.ops);
}

function normalizePatchPack(input: unknown): PatchPack {
  if (!isRecord(input)) throw new Error('Invalid patch pack.');
  const version = readOwnField(input, 'version');
  const baseFingerprint = readOwnField(input, 'baseFingerprint');
  const rawOps = readOwnField(input, 'ops');
  if (
    version !== 1 ||
    typeof baseFingerprint !== 'string' ||
    !baseFingerprint.trim() ||
    !Array.isArray(rawOps)
  ) {
    throw new Error(
      'Invalid patch pack: expected version 1, baseFingerprint, and ops.'
    );
  }
  const ops = snapshotDenseArray(rawOps, 'Invalid patch pack ops')
    .map((op, index) =>
      withPatchOpReason(op, `ops[${index}]`, () => normalizePatchOp(op))
    )
    .sort(comparePatchOps);
  return { version: 1, baseFingerprint, ops };
}

function normalizePatchOp(input: unknown): PatchOpV1 {
  if (!isRecord(input)) throw new Error('Invalid patch operation.');
  const opKind = readOwnField(input, 'op');
  if (opKind === undefined) throw new Error('Invalid patch operation.');
  const id = normalizeId(readOwnField(input, 'id'));
  const rawTs = readOwnField(input, 'ts');
  const actor = readOwnField(input, 'actor');
  if (
    typeof rawTs !== 'number' ||
    !Number.isFinite(rawTs) ||
    typeof actor !== 'string' ||
    !actor.trim()
  ) {
    throw new Error(
      'Invalid patch operation: ts must be finite and actor must be non-empty.'
    );
  }
  const ts = Object.is(rawTs, -0) ? 0 : rawTs;
  if (opKind === 'remove') return { op: 'remove', id, ts, actor };
  const rawDoc = readOwnField(input, 'doc');
  if (opKind !== 'upsert' || !isRecord(rawDoc)) {
    throw new Error('Invalid patch operation: expected upsert or remove.');
  }
  const docId = readOwnField(rawDoc, 'id');
  const docText = readOwnField(rawDoc, 'text');
  const docHeading = readOwnField(rawDoc, 'heading');
  const docNamespace = readOwnField(rawDoc, 'namespace');
  if (docId !== id || typeof docText !== 'string' || !docText.trim()) {
    throw new Error(
      'Invalid patch upsert: doc.id must match id and doc.text must be non-empty.'
    );
  }
  if (docHeading !== undefined && typeof docHeading !== 'string') {
    throw new Error('Invalid patch upsert heading.');
  }
  if (docNamespace !== undefined && typeof docNamespace !== 'string') {
    throw new Error('Invalid patch upsert namespace.');
  }
  return {
    op: 'upsert',
    id,
    ts,
    actor,
    doc: {
      id,
      text: docText,
      ...(docHeading !== undefined ? { heading: docHeading } : {}),
      ...(docNamespace !== undefined ? { namespace: docNamespace } : {}),
    },
  };
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function compareOptionalStrings(
  a: string | undefined,
  b: string | undefined
): number {
  if (a === undefined && b === undefined) return 0;
  if (a === undefined) return -1;
  if (b === undefined) return 1;
  return compareStrings(a, b);
}

function comparePatchOps(a: PatchOpV1, b: PatchOpV1): number {
  const tsDiff = a.ts - b.ts;
  if (tsDiff !== 0) return tsDiff < 0 ? -1 : 1;
  const actorDiff = compareStrings(a.actor, b.actor);
  if (actorDiff !== 0) return actorDiff;
  const idDiff = compareStrings(a.id, b.id);
  if (idDiff !== 0) return idDiff;
  const opDiff = compareStrings(a.op, b.op);
  if (opDiff !== 0) return opDiff;
  if (a.op === 'remove' || b.op === 'remove') return 0;
  const textDiff = compareStrings(a.doc.text, b.doc.text);
  if (textDiff !== 0) return textDiff;
  const headingDiff = compareOptionalStrings(a.doc.heading, b.doc.heading);
  if (headingDiff !== 0) return headingDiff;
  return compareOptionalStrings(a.doc.namespace, b.doc.namespace);
}

function normalizeId(id: unknown): string {
  if (typeof id !== 'string' || !id.trim()) {
    throw new Error('Patch operation id must be a non-empty string.');
  }
  return id;
}
