import { createPackFingerprint } from './semantic/sidecar.js';
import { getTextEncoder } from './utils/utf8.js';
import type { BuildInputDoc } from './builder.js';
import type { Pack } from './pack.runtime.js';
import { createLivePack, type LivePack } from './live.js';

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

const OBJ_TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const ERROR_IS_ERROR = (
  Error as ErrorConstructor & { isError?: (v: unknown) => boolean }
).isError;
const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const ARRAY_BUFFER_DETACHED = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;

function hasIntrinsicSlot(
  fn: Function | undefined,
  value: unknown,
  ...args: unknown[]
): boolean {
  if (!fn) return false;
  try {
    Reflect.apply(fn, value, args);
    return true;
  } catch {
    return false;
  }
}

function hasOwn(obj: object, key: PropertyKey): boolean {
  return HAS_OWN.call(obj, key);
}

function readOwnField(obj: Record<string, unknown>, key: string): unknown {
  return hasOwn(obj, key) ? obj[key] : undefined;
}

function hasBuiltinBrand(value: object): boolean {
  return (
    ArrayBuffer.isView(value) ||
    hasIntrinsicSlot(TYPED_ARRAY_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(DATA_VIEW_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(DATE_VALUE_OF, value) ||
    hasIntrinsicSlot(REGEXP_SOURCE, value) ||
    hasIntrinsicSlot(MAP_SIZE, value) ||
    hasIntrinsicSlot(SET_SIZE, value) ||
    hasIntrinsicSlot(WEAK_MAP_HAS, value, {}) ||
    hasIntrinsicSlot(WEAK_SET_HAS, value, {}) ||
    hasIntrinsicSlot(PROMISE_THEN, value) ||
    hasIntrinsicSlot(WEAK_REF_DEREF, value) ||
    hasIntrinsicSlot(FINALIZATION_UNREGISTER, value, {}) ||
    hasIntrinsicSlot(STRING_VALUE_OF, value) ||
    hasIntrinsicSlot(NUMBER_VALUE_OF, value) ||
    hasIntrinsicSlot(BOOLEAN_VALUE_OF, value) ||
    hasIntrinsicSlot(BIGINT_VALUE_OF, value) ||
    hasIntrinsicSlot(SYMBOL_VALUE_OF, value)
  );
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    return false;
  let proto: object | null;
  try {
    proto = Object.getPrototypeOf(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) return false;
  if (typeof ERROR_IS_ERROR === 'function' && ERROR_IS_ERROR(value))
    return false;
  if (value instanceof Error) return false;
  try {
    if (hasOwn(value, Symbol.toStringTag)) return false;
    if (OBJ_TO_STRING.call(value) !== '[object Object]') return false;
  } catch {
    return false;
  }
  if (hasBuiltinBrand(value)) return false;
  return true;
}

function isDetachedArrayBuffer(buffer: ArrayBufferLike): boolean {
  if (ARRAY_BUFFER_DETACHED) {
    try {
      if (Reflect.apply(ARRAY_BUFFER_DETACHED, buffer, []) === true)
        return true;
    } catch {
      // SharedArrayBuffer
    }
  }
  try {
    new Uint8Array(buffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function copyIntrinsicUint8Array(value: unknown): Uint8Array {
  if (!value || typeof value !== 'object' || !TYPED_ARRAY_TAG) {
    throw new Error('Invalid patch pack payload: expected Uint8Array.');
  }
  let tag: unknown;
  try {
    tag = Reflect.apply(TYPED_ARRAY_TAG, value, []);
  } catch {
    throw new Error('Invalid patch pack payload: expected Uint8Array.');
  }
  if (tag !== 'Uint8Array') {
    throw new Error('Invalid patch pack payload: expected Uint8Array.');
  }
  const buffer = TYPED_ARRAY_BUFFER
    ? (Reflect.apply(TYPED_ARRAY_BUFFER, value, []) as ArrayBufferLike)
    : (value as Uint8Array).buffer;
  if (isDetachedArrayBuffer(buffer)) {
    throw new Error(
      'Invalid patch pack payload: backing ArrayBuffer is detached.'
    );
  }
  const byteOffset = TYPED_ARRAY_BYTE_OFFSET
    ? Number(Reflect.apply(TYPED_ARRAY_BYTE_OFFSET, value, []))
    : (value as Uint8Array).byteOffset;
  const byteLength = TYPED_ARRAY_BYTE_LENGTH
    ? Number(Reflect.apply(TYPED_ARRAY_BYTE_LENGTH, value, []))
    : (value as Uint8Array).byteLength;
  let view: Uint8Array;
  try {
    view = new Uint8Array(buffer, byteOffset, byteLength);
  } catch {
    throw new Error(
      'Invalid patch pack payload: backing ArrayBuffer is detached.'
    );
  }
  const copy = new Uint8Array(byteLength);
  copy.set(view);
  return copy;
}

function hasOwnProtoKeyRecursive(value: unknown, depth = 0): boolean {
  if (depth > 64 || value === null || typeof value !== 'object') return false;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      if (hasOwn(value, i) && hasOwnProtoKeyRecursive(value[i], depth + 1))
        return true;
    }
    return false;
  }
  if (hasOwn(value, '__proto__')) return true;
  for (const key of Object.keys(value)) {
    if (
      hasOwnProtoKeyRecursive(
        (value as Record<string, unknown>)[key],
        depth + 1
      )
    )
      return true;
  }
  return false;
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
  const normalized = normalizePatchPack(pack);
  const nextOp = normalizePatchOp(op);
  return {
    version: 1,
    baseFingerprint: normalized.baseFingerprint,
    ops: [...normalized.ops, nextOp].sort(comparePatchOps),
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
  const bytes = copyIntrinsicUint8Array(data);
  let parsed: unknown;
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Invalid patch pack payload.');
  }
  if (hasOwnProtoKeyRecursive(parsed)) {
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

  const live = await createLivePack(base);
  for (const op of normalized.ops) {
    if (op.op === 'upsert') {
      await live.addDocument(op.doc);
    } else {
      // A remove for an already-absent id is intentionally idempotent when
      // replaying independently produced patch streams.
      try {
        await live.removeDocument(op.id);
      } catch (error) {
        const isErr =
          error instanceof Error ||
          (typeof ERROR_IS_ERROR === 'function' && ERROR_IS_ERROR(error));
        let msg = '';
        if (isErr) {
          try {
            const rawMsg = (error as { message?: unknown }).message;
            msg = typeof rawMsg === 'string' ? rawMsg : '';
          } catch {
            msg = '';
          }
        }
        if (!isErr || !/unknown id/i.test(msg)) throw error;
      }
    }
  }
  return live;
}

function normalizePatchPack(input: unknown): PatchPack {
  if (!isPlainRecord(input) || hasOwn(input, '__proto__')) {
    throw new Error('Invalid patch pack.');
  }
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
  const len = rawOps.length;
  const ops: PatchOpV1[] = [];
  for (let i = 0; i < len; i += 1) {
    if (rawOps.length !== len || !hasOwn(rawOps, i)) {
      throw new Error('Invalid patch pack: ops must be a dense array.');
    }
    ops.push(normalizePatchOp(rawOps[i]));
  }
  if (rawOps.length !== len) {
    throw new Error('Invalid patch pack: ops mutated during normalization.');
  }
  ops.sort(comparePatchOps);
  return { version: 1, baseFingerprint, ops };
}

function normalizePatchOp(input: unknown): PatchOpV1 {
  if (!isPlainRecord(input) || hasOwn(input, '__proto__')) {
    throw new Error('Invalid patch operation.');
  }
  const opKind = readOwnField(input, 'op');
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
  if (
    opKind !== 'upsert' ||
    !isPlainRecord(rawDoc) ||
    hasOwn(rawDoc, '__proto__')
  ) {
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
  if (a.ts !== b.ts) return a.ts < b.ts ? -1 : 1;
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
