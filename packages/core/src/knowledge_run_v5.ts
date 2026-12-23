import {
  V5_MAX_CBOR_DEPTH,
  canonicalCbor,
  decodeCanonicalCbor,
  digestDomain,
  type CborValue,
  type Digest,
} from './knowledge_image_v5.js';

export type KnowledgeRunStatusV1 = 'pending' | 'running' | 'paused' | 'completed' | 'failed';
export type KnowledgeRunEventKindV1 = 'run.started' | 'run.checkpointed' | 'run.resumed' | 'run.completed' | 'run.failed';
export type KnowledgeRunStateV1 = Record<string, CborValue>;

export type KnowledgeRunEventV1 = {
  version: 1;
  id: Digest;
  runId: Digest;
  sequence: number;
  kind: KnowledgeRunEventKindV1;
  at: number;
  payload: Record<string, CborValue>;
};

export type KnowledgeRunCheckpointV1 = {
  sequence: number;
  stateRoot: Digest;
  state: KnowledgeRunStateV1;
};

export type KnowledgeRunV1 = {
  version: 1;
  runId: Digest;
  agentId: string;
  imageStateRoot: Digest;
  inputRoot: Digest;
  createdAt: number;
  updatedAt: number;
  status: KnowledgeRunStatusV1;
  sequence: number;
  events: KnowledgeRunEventV1[];
  checkpoint?: KnowledgeRunCheckpointV1;
  runRoot: Digest;
};

export type CreateKnowledgeRunOptionsV1 = {
  agentId: string;
  imageStateRoot: Digest;
  input: KnowledgeRunStateV1;
  createdAt: number;
};

export function knowledgeRunInputRootV1(input: KnowledgeRunStateV1): Digest {
  const cloned = cloneValidCborRecord(input, 'Malformed V5 run input.');
  return digestDomain('run-input', canonicalCbor(cloned));
}

export function createKnowledgeRunV1(options: CreateKnowledgeRunOptionsV1): KnowledgeRunV1 {
  if (!isPlainRecord(options)) throw new Error('Malformed V5 durable run options.');
  const agentId = ownField(options, 'agentId') as string;
  const imageStateRoot = ownField(options, 'imageStateRoot') as Digest;
  const createdAt = ownField(options, 'createdAt') as number;
  const rawInput = ownField(options, 'input') as KnowledgeRunStateV1;
  validateBase(agentId, imageStateRoot, createdAt);
  const inputRoot = knowledgeRunInputRootV1(rawInput);
  const runId = digestDomain('run-id', canonicalCbor({ agentId, createdAt, imageStateRoot, inputRoot, version: 1 } as unknown as CborValue));
  return rebuild({ version: 1, runId, agentId, imageStateRoot, inputRoot, createdAt, updatedAt: createdAt, status: 'pending', sequence: 0, events: [] });
}

export function startKnowledgeRunV1(run: KnowledgeRunV1, at: number): KnowledgeRunV1 {
  return append(run, 'run.started', {}, at, 'running');
}

export function checkpointKnowledgeRunV1(run: KnowledgeRunV1, state: KnowledgeRunStateV1, at: number): KnowledgeRunV1 {
  validateAt(at);
  const clonedState = cloneValidCborRecord(state, 'Malformed V5 run checkpoint.');
  const stateRoot = digestDomain('run-state', canonicalCbor(clonedState));
  const next = append(run, 'run.checkpointed', { stateRoot }, at, 'paused');
  return rebuild({ ...next, checkpoint: { sequence: next.sequence, stateRoot, state: clonedState } });
}

export function resumeKnowledgeRunV1(run: KnowledgeRunV1, at: number): KnowledgeRunV1 {
  const snap = snapshotRunInput(run);
  if (!snap.checkpoint) throw new Error('V5 run cannot resume without a checkpoint.');
  return append(snap, 'run.resumed', { stateRoot: snap.checkpoint.stateRoot }, at, 'running');
}

export function completeKnowledgeRunV1(run: KnowledgeRunV1, result: KnowledgeRunStateV1 = {}, at: number): KnowledgeRunV1 {
  const clonedResult = cloneValidCborRecord(result, 'Malformed V5 run completion result.');
  return append(run, 'run.completed', clonedResult, at, 'completed');
}

export function failKnowledgeRunV1(run: KnowledgeRunV1, error: string, at: number): KnowledgeRunV1 {
  if (typeof error !== 'string' || !error.trim()) throw new Error('V5 run failure message must be non-empty.');
  return append(run, 'run.failed', { error }, at, 'failed');
}

export function verifyKnowledgeRunV1(run: KnowledgeRunV1): void {
  verifyVerifiedSnapshot(snapshotRunInput(run));
}

function verifyVerifiedSnapshot(run: KnowledgeRunV1): void {
  if (!isPlainRecord(run) || !hasAllowedKeys(run, RUN_REQUIRED_KEYS, RUN_OPTIONAL_KEYS) || run.version !== 1 || !isDigest(run.runId) || typeof run.agentId !== 'string' || !run.agentId.trim() || !isDigest(run.imageStateRoot) || !isDigest(run.inputRoot) || !isDigest(run.runRoot) || !isNonNegativeSafeInteger(run.createdAt) || !isNonNegativeSafeInteger(run.updatedAt) || !isNonNegativeSafeInteger(run.sequence) || !['pending', 'running', 'paused', 'completed', 'failed'].includes(run.status) || !Array.isArray(run.events)) throw new Error('Malformed V5 durable run.');
  const expectedRunId = digestDomain('run-id', canonicalCbor({ agentId: run.agentId, createdAt: run.createdAt, imageStateRoot: run.imageStateRoot, inputRoot: run.inputRoot, version: 1 } as unknown as CborValue));
  if (run.runId !== expectedRunId) throw new Error('V5 durable run identity mismatch.');
  if (run.sequence !== run.events.length) throw new Error('Malformed V5 durable run sequence.');
  let status: KnowledgeRunStatusV1 = 'pending';
  let lastAt = run.createdAt;
  let latestCheckpoint: { sequence: number; stateRoot: Digest } | undefined;
  for (let index = 0; index < run.events.length; index++) {
    const event = run.events[index];
    if (!hasOwn(run.events, String(index)) || !validEvent(event, run.runId, index + 1)) throw new Error('Malformed V5 run journal.');
    if (event.at < lastAt) throw new Error('V5 run event time cannot move backwards.');
    lastAt = event.at;
    if (event.kind === 'run.started' && status === 'pending') {
      if (!hasExactKeys(event.payload, [])) throw new Error('Malformed V5 run start event.');
      status = 'running';
    } else if (event.kind === 'run.checkpointed' && status === 'running') {
      if (!hasExactKeys(event.payload, ['stateRoot']) || !isDigest(event.payload.stateRoot)) throw new Error('Malformed V5 run checkpoint event.');
      latestCheckpoint = { sequence: event.sequence, stateRoot: event.payload.stateRoot };
      status = 'paused';
    } else if (event.kind === 'run.resumed' && status === 'paused') {
      if (!latestCheckpoint || !hasExactKeys(event.payload, ['stateRoot']) || event.payload.stateRoot !== latestCheckpoint.stateRoot) throw new Error('V5 run resume event does not match latest checkpoint.');
      status = 'running';
    } else if (event.kind === 'run.completed' && (status === 'running' || status === 'paused')) status = 'completed';
    else if (event.kind === 'run.failed' && (status === 'running' || status === 'paused')) {
      if (!hasExactKeys(event.payload, ['error']) || typeof event.payload.error !== 'string' || !event.payload.error.trim()) throw new Error('V5 run failure message must be non-empty.');
      status = 'failed';
    } else throw new Error('Invalid V5 run state transition.');
  }
  if (run.updatedAt !== lastAt) throw new Error('V5 run updatedAt does not match journal.');
  if (status !== run.status) throw new Error('V5 run status does not match its journal.');
  if (latestCheckpoint === undefined) {
    if (run.checkpoint !== undefined) throw new Error('V5 run checkpoint journal mismatch.');
  } else {
    if (!isPlainRecord(run.checkpoint) || !hasExactKeys(run.checkpoint, CHECKPOINT_KEYS) || !isNonNegativeSafeInteger(run.checkpoint.sequence) || run.checkpoint.sequence < 1 || run.checkpoint.sequence > run.sequence || !isDigest(run.checkpoint.stateRoot) || !isValidCborRecord(run.checkpoint.state)) throw new Error('Malformed V5 run checkpoint.');
    if (run.checkpoint.sequence !== latestCheckpoint.sequence || run.checkpoint.stateRoot !== latestCheckpoint.stateRoot) throw new Error('V5 run checkpoint journal mismatch.');
    if (digestDomain('run-state', canonicalCbor(run.checkpoint.state)) !== run.checkpoint.stateRoot) throw new Error('Malformed V5 run checkpoint.');
  }
  if (run.runRoot !== computeRunRoot(run)) throw new Error('V5 durable run root mismatch.');
}

export function serializeKnowledgeRunV1(run: KnowledgeRunV1): Uint8Array {
  const snap = snapshotRunInput(run);
  verifyVerifiedSnapshot(snap);
  return canonicalCbor(runToCbor(snap));
}

export function deserializeKnowledgeRunV1(bytes: Uint8Array): KnowledgeRunV1 {
  const copied = copyIntrinsicUint8Array(bytes, 'Malformed V5 durable run bytes.');
  const value = asRecord(decodeCanonicalCbor(copied));
  assertKeys(value, RUN_REQUIRED_KEYS, RUN_OPTIONAL_KEYS);
  const run: KnowledgeRunV1 = {
    version: asVersion(value.version),
    runId: asDigest(value.runId),
    agentId: asString(value.agentId),
    imageStateRoot: asDigest(value.imageStateRoot),
    inputRoot: asDigest(value.inputRoot),
    createdAt: asNumber(value.createdAt),
    updatedAt: asNumber(value.updatedAt),
    status: asStatus(value.status),
    sequence: asNumber(value.sequence),
    events: asEvents(value.events),
    ...(value.checkpoint === undefined ? {} : { checkpoint: asCheckpoint(value.checkpoint) }),
    runRoot: asDigest(value.runRoot),
  };
  verifyVerifiedSnapshot(run);
  if (!bytesEqual(canonicalCbor(runToCbor(run)), copied)) throw new Error('Non-canonical V5 durable run.');
  return run;
}

function append(run: KnowledgeRunV1, kind: KnowledgeRunEventKindV1, payload: Record<string, CborValue>, at: number, status: KnowledgeRunStatusV1): KnowledgeRunV1 {
  const snap = snapshotRunInput(run);
  verifyVerifiedSnapshot(snap);
  validateAt(at);
  if (at < snap.updatedAt) throw new Error('V5 run event time cannot move backwards.');
  const allowed = snap.status === 'pending' && kind === 'run.started' || snap.status === 'running' && ['run.checkpointed', 'run.completed', 'run.failed'].includes(kind) || snap.status === 'paused' && ['run.resumed', 'run.failed'].includes(kind);
  if (!allowed) throw new Error(`Invalid V5 run transition: ${snap.status} -> ${kind}.`);
  const eventBody = { at, kind, payload, runId: snap.runId, sequence: snap.sequence + 1, version: 1 as const };
  const event: KnowledgeRunEventV1 = { ...eventBody, id: digestDomain('run-event', canonicalCbor(eventBody as unknown as CborValue)) };
  return rebuild({ ...snap, status, sequence: snap.sequence + 1, updatedAt: at, events: [...snap.events, event] });
}

function rebuild(run: Omit<KnowledgeRunV1, 'runRoot'>): KnowledgeRunV1 {
  const next = {
    ...run,
    events: run.events.map((event) => ({ ...event, payload: cloneCborRecord(event.payload) })),
    ...(run.checkpoint ? { checkpoint: { ...run.checkpoint, state: cloneCborRecord(run.checkpoint.state) } } : {}),
  } as KnowledgeRunV1;
  return { ...next, runRoot: computeRunRoot(next) };
}

function computeRunRoot(run: KnowledgeRunV1): Digest {
  return digestDomain('run', canonicalCbor(runToCbor({ ...run, runRoot: undefined } as unknown as KnowledgeRunV1)));
}

function runToCbor(run: KnowledgeRunV1): CborValue {
  const value: Record<string, CborValue> = { agentId: run.agentId, createdAt: run.createdAt, events: run.events.map(eventToCbor), imageStateRoot: run.imageStateRoot, inputRoot: run.inputRoot, runId: run.runId, sequence: run.sequence, status: run.status, updatedAt: run.updatedAt, version: run.version };
  if (run.checkpoint) value.checkpoint = { sequence: run.checkpoint.sequence, state: run.checkpoint.state, stateRoot: run.checkpoint.stateRoot };
  if (typeof run.runRoot === 'string') value.runRoot = run.runRoot;
  return value;
}
function eventToCbor(event: KnowledgeRunEventV1): CborValue { return { at: event.at, id: event.id, kind: event.kind, payload: event.payload, runId: event.runId, sequence: event.sequence, version: event.version }; }
const DIGEST_RE = /^sha256-[0-9a-f]{64}$/;
const MAX_CBOR_UINT = (1n << 64n) - 1n;
const MIN_CBOR_NINT = -(1n << 64n);
const RUN_REQUIRED_KEYS = ['agentId', 'createdAt', 'events', 'imageStateRoot', 'inputRoot', 'runId', 'runRoot', 'sequence', 'status', 'updatedAt', 'version'];
const RUN_OPTIONAL_KEYS = ['checkpoint'];
const EVENT_KEYS = ['at', 'id', 'kind', 'payload', 'runId', 'sequence', 'version'];
const CHECKPOINT_KEYS = ['sequence', 'state', 'stateRoot'];

const OBJ_TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const ERROR_IS_ERROR = (Error as ErrorConstructor & { isError?: (v: unknown) => boolean }).isError;
const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, Symbol.toStringTag)?.get;
const TYPED_ARRAY_BUFFER = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, 'buffer')?.get;
const TYPED_ARRAY_BYTE_OFFSET = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, 'byteOffset')?.get;
const TYPED_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, 'byteLength')?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength')?.get;
const ARRAY_BUFFER_DETACHED = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'detached')?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(DataView.prototype, 'byteLength')?.get;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(RegExp.prototype, 'source')?.get;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_REF_DEREF = typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_UNREGISTER =
  typeof FinalizationRegistry === 'function' ? FinalizationRegistry.prototype.unregister : undefined;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;

function hasIntrinsicSlot(fn: Function | undefined, value: unknown, ...args: unknown[]): boolean {
  if (!fn) return false;
  try {
    Reflect.apply(fn, value, args);
    return true;
  } catch {
    return false;
  }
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

function isIntrinsicUint8Array(value: unknown): value is Uint8Array {
  if (!value || typeof value !== 'object' || !TYPED_ARRAY_TAG) return false;
  try {
    return Reflect.apply(TYPED_ARRAY_TAG, value, []) === 'Uint8Array';
  } catch {
    return false;
  }
}

function isDetachedArrayBuffer(buffer: ArrayBufferLike): boolean {
  if (ARRAY_BUFFER_DETACHED) {
    try {
      if (Reflect.apply(ARRAY_BUFFER_DETACHED, buffer, []) === true) return true;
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

function copyIntrinsicUint8Array(value: unknown, errMsg: string): Uint8Array {
  if (!isIntrinsicUint8Array(value)) throw new Error(errMsg);
  const buffer = TYPED_ARRAY_BUFFER
    ? (Reflect.apply(TYPED_ARRAY_BUFFER, value, []) as ArrayBufferLike)
    : value.buffer;
  if (isDetachedArrayBuffer(buffer)) throw new Error(errMsg);
  const byteOffset = TYPED_ARRAY_BYTE_OFFSET
    ? Number(Reflect.apply(TYPED_ARRAY_BYTE_OFFSET, value, []))
    : value.byteOffset;
  const byteLength = TYPED_ARRAY_BYTE_LENGTH
    ? Number(Reflect.apply(TYPED_ARRAY_BYTE_LENGTH, value, []))
    : value.byteLength;
  let view: Uint8Array;
  try {
    view = new Uint8Array(buffer, byteOffset, byteLength);
  } catch {
    throw new Error(errMsg);
  }
  const copy = new Uint8Array(byteLength);
  copy.set(view);
  return copy;
}

function defineOwnDataProperty(target: Record<string, unknown>, key: string, value: unknown): void {
  Object.defineProperty(target, key, { value, enumerable: true, writable: true, configurable: true });
}

function ownField(record: Record<string, unknown>, key: string): unknown {
  return hasOwn(record, key) ? record[key] : undefined;
}

function snapshotShallowRecord(value: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value)) {
    defineOwnDataProperty(out, key, value[key]);
  }
  return out;
}

function snapshotRunInput(run: unknown): KnowledgeRunV1 {
  if (!isPlainRecord(run)) throw new Error('Malformed V5 durable run.');
  const snap = snapshotShallowRecord(run);
  const rawEvents = ownField(snap, 'events');
  if (Array.isArray(rawEvents)) {
    const len = rawEvents.length;
    const events: unknown[] = [];
    for (let i = 0; i < len; i += 1) {
      if (rawEvents.length !== len || !hasOwn(rawEvents, String(i))) {
        throw new Error('Malformed V5 run journal.');
      }
      const ev = rawEvents[i];
      if (!isPlainRecord(ev)) throw new Error('Malformed V5 run journal.');
      const evSnap = snapshotShallowRecord(ev);
      if (hasOwn(evSnap, 'payload') && isPlainRecord(evSnap.payload)) {
        defineOwnDataProperty(evSnap, 'payload', cloneValidCborRecord(evSnap.payload, 'Malformed V5 run journal.'));
      }
      events.push(evSnap);
    }
    if (rawEvents.length !== len) throw new Error('Malformed V5 run journal.');
    defineOwnDataProperty(snap, 'events', events);
  }
  if (hasOwn(snap, 'checkpoint')) {
    const rawCp = snap.checkpoint;
    if (isPlainRecord(rawCp)) {
      const cpSnap = snapshotShallowRecord(rawCp);
      if (hasOwn(cpSnap, 'state') && isPlainRecord(cpSnap.state)) {
        defineOwnDataProperty(cpSnap, 'state', cloneValidCborRecord(cpSnap.state, 'Malformed V5 run checkpoint.'));
      }
      defineOwnDataProperty(snap, 'checkpoint', cpSnap);
    }
  }
  return snap as unknown as KnowledgeRunV1;
}

function validEvent(event: KnowledgeRunEventV1, runId: Digest, sequence: number): boolean { return isPlainRecord(event) && hasExactKeys(event, EVENT_KEYS) && event.version === 1 && event.runId === runId && event.sequence === sequence && typeof event.kind === 'string' && isNonNegativeSafeInteger(event.at) && isValidCborRecord(event.payload) && isDigest(event.id) && digestDomain('run-event', canonicalCbor({ at: event.at, kind: event.kind, payload: event.payload, runId: event.runId, sequence: event.sequence, version: 1 } as unknown as CborValue)) === event.id; }
function validateBase(agentId: string, imageStateRoot: Digest, at: number): void { if (typeof agentId !== 'string' || !agentId.trim()) throw new Error('V5 run agent ID must be non-empty.'); if (!isDigest(imageStateRoot)) throw new Error('V5 run image state root is invalid.'); validateAt(at); }
function validateAt(at: number): void { if (!isNonNegativeSafeInteger(at)) throw new Error('V5 run time must be a non-negative safe integer.'); }
function isNonNegativeSafeInteger(value: unknown): value is number { return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && !Object.is(value, -0); }
function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
  } catch {
    return false;
  }
  let proto: object | null;
  try {
    proto = Object.getPrototypeOf(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) {
    let parent: object | null;
    try {
      parent = Object.getPrototypeOf(proto);
    } catch {
      return false;
    }
    if (parent !== null) return false;
  }
  if (typeof ERROR_IS_ERROR === 'function' && ERROR_IS_ERROR(value)) return false;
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
function hasOwn(record: object, key: PropertyKey): boolean { return HAS_OWN.call(record, key); }
function hasAllowedKeys(record: Record<string, unknown>, required: readonly string[], optional: readonly string[]): boolean { const allowed = new Set([...required, ...optional]); const keys = Object.keys(record); return required.every((key) => hasOwn(record, key)) && keys.every((key) => allowed.has(key)); }
function hasExactKeys(record: Record<string, unknown>, required: readonly string[]): boolean { return hasAllowedKeys(record, required, []); }
function isDigest(value: unknown): value is Digest { return typeof value === 'string' && DIGEST_RE.test(value); }
function isValidCborRecord(value: unknown): value is Record<string, CborValue> { return isPlainRecord(value) && isValidCborValue(value, 1, new WeakSet<object>()); }
function cloneValidCborRecord(value: unknown, message: string): Record<string, CborValue> {
  if (!isPlainRecord(value)) throw new Error(message);
  return cloneValidCborValue(value, 1, new WeakSet<object>(), message) as Record<string, CborValue>;
}
function cloneValidCborValue(value: unknown, depth: number, seen: WeakSet<object>, message: string): CborValue {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return value;
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || Object.is(value, -0)) throw new Error(message);
    return value;
  }
  if (typeof value === 'bigint') {
    if (value < MIN_CBOR_NINT || value > MAX_CBOR_UINT) throw new Error(message);
    return value;
  }
  if (isIntrinsicUint8Array(value)) return copyIntrinsicUint8Array(value, message);
  if (depth > V5_MAX_CBOR_DEPTH || typeof value !== 'object' || value === null) throw new Error(message);
  if (seen.has(value)) throw new Error(message);
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const len = value.length;
      const out: CborValue[] = [];
      for (let i = 0; i < len; i += 1) {
        if (value.length !== len || !hasOwn(value, String(i))) throw new Error(message);
        out.push(cloneValidCborValue(value[i], depth + 1, seen, message));
      }
      if (value.length !== len) throw new Error(message);
      return out;
    }
    if (!isPlainRecord(value)) throw new Error(message);
    const out: Record<string, CborValue> = {};
    for (const key of Object.keys(value)) {
      defineOwnDataProperty(out as Record<string, unknown>, key, cloneValidCborValue(value[key], depth + 1, seen, message));
    }
    return out;
  } finally {
    seen.delete(value);
  }
}
function isValidCborValue(value: unknown, depth: number, seen: WeakSet<object>): boolean {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return true;
  if (typeof value === 'number') return Number.isSafeInteger(value) && !Object.is(value, -0);
  if (typeof value === 'bigint') return value >= MIN_CBOR_NINT && value <= MAX_CBOR_UINT;
  if (isIntrinsicUint8Array(value)) {
    try {
      copyIntrinsicUint8Array(value, 'bad');
      return true;
    } catch {
      return false;
    }
  }
  if (depth > V5_MAX_CBOR_DEPTH || typeof value !== 'object' || value === null) return false;
  if (seen.has(value)) return false;
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const len = value.length;
      for (let i = 0; i < len; i++) {
        if (value.length !== len || !hasOwn(value, String(i)) || !isValidCborValue(value[i], depth + 1, seen)) return false;
      }
      return value.length === len;
    }
    if (isPlainRecord(value)) {
      for (const key of Object.keys(value)) {
        if (!isValidCborValue(value[key], depth + 1, seen)) return false;
      }
      return true;
    }
    return false;
  } finally {
    seen.delete(value);
  }
}
function cloneCborRecord(record: Record<string, CborValue>): Record<string, CborValue> { return cloneValidCborRecord(record, 'Malformed V5 run state.'); }
function asRecord(value: CborValue): Record<string, CborValue> { if (!isPlainRecord(value)) throw new Error('Malformed V5 run record.'); return value as Record<string, CborValue>; }
function assertKeys(record: Record<string, CborValue>, required: readonly string[], optional: readonly string[]): void { if (!hasAllowedKeys(record, required, optional)) throw new Error('Malformed V5 run fields.'); }
function asString(value: CborValue | undefined): string { if (typeof value !== 'string') throw new Error('Malformed V5 run text.'); return value; }
function asVersion(value: CborValue | undefined): 1 { return asNumber(value) === 1 ? 1 : (() => { throw new Error('Unsupported V5 run version.'); })(); }
function asNumber(value: CborValue | undefined): number { if (typeof value === 'bigint') { if (value < BigInt(Number.MIN_SAFE_INTEGER) || value > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('Malformed V5 run integer.'); return Number(value); } if (typeof value !== 'number' || !Number.isSafeInteger(value) || Object.is(value, -0)) throw new Error('Malformed V5 run integer.'); return value; }
function asDigest(value: CborValue | undefined): Digest { const digest = asString(value); if (!isDigest(digest)) throw new Error('Malformed V5 run digest.'); return digest; }
function asStatus(value: CborValue | undefined): KnowledgeRunStatusV1 { const status = asString(value); if (!['pending', 'running', 'paused', 'completed', 'failed'].includes(status)) throw new Error('Malformed V5 run status.'); return status as KnowledgeRunStatusV1; }
function asEvents(value: CborValue | undefined): KnowledgeRunEventV1[] { if (!Array.isArray(value)) throw new Error('Malformed V5 run events.'); const len = value.length; const out: KnowledgeRunEventV1[] = []; for (let i = 0; i < len; i += 1) { if (value.length !== len || !hasOwn(value, String(i))) throw new Error('Malformed V5 run events.'); const event = asRecord(value[i]); assertKeys(event, EVENT_KEYS, []); out.push({ version: asVersion(event.version), id: asDigest(event.id), runId: asDigest(event.runId), sequence: asNumber(event.sequence), kind: asString(event.kind) as KnowledgeRunEventKindV1, at: asNumber(event.at), payload: normalizeStateValue(asRecord(event.payload)) as Record<string, CborValue> }); } return out; }
function asCheckpoint(value: CborValue): KnowledgeRunCheckpointV1 { const checkpoint = asRecord(value); assertKeys(checkpoint, CHECKPOINT_KEYS, []); return { sequence: asNumber(checkpoint.sequence), stateRoot: asDigest(checkpoint.stateRoot), state: normalizeStateValue(asRecord(checkpoint.state)) as KnowledgeRunStateV1 }; }
function normalizeStateValue(value: CborValue): CborValue { if (typeof value === 'bigint' && value >= BigInt(Number.MIN_SAFE_INTEGER) && value <= BigInt(Number.MAX_SAFE_INTEGER)) return Number(value); if (Array.isArray(value)) return value.map(normalizeStateValue); if (value && typeof value === 'object' && !isIntrinsicUint8Array(value)) { const out: Record<string, CborValue> = {}; for (const key of Object.keys(value)) { defineOwnDataProperty(out as Record<string, unknown>, key, normalizeStateValue((value as Record<string, CborValue>)[key])); } return out; } return value; }
function bytesEqual(left: Uint8Array, right: Uint8Array): boolean { return left.length === right.length && left.every((value, index) => value === right[index]); }
