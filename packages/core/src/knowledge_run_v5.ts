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
  const snapped = snapshotCborRecord(input, 'Malformed V5 run input.');
  return digestDomain('run-input', canonicalCbor(snapped));
}

export function createKnowledgeRunV1(options: CreateKnowledgeRunOptionsV1): KnowledgeRunV1 {
  if (!isPlainRecord(options)) throw new Error('Malformed V5 durable run options.');
  const agentId = readOwn(options, 'agentId');
  const imageStateRoot = readOwn(options, 'imageStateRoot');
  const createdAt = readOwn(options, 'createdAt');
  const input = readOwn(options, 'input');
  validateBase(agentId, imageStateRoot, createdAt);
  const inputRoot = knowledgeRunInputRootV1(input as KnowledgeRunStateV1);
  const runId = digestDomain('run-id', canonicalCbor({ agentId, createdAt, imageStateRoot, inputRoot, version: 1 } as unknown as CborValue));
  return rebuild({
    version: 1,
    runId,
    agentId: agentId as string,
    imageStateRoot: imageStateRoot as Digest,
    inputRoot,
    createdAt: createdAt as number,
    updatedAt: createdAt as number,
    status: 'pending',
    sequence: 0,
    events: [],
  });
}

export function startKnowledgeRunV1(run: KnowledgeRunV1, at: number): KnowledgeRunV1 {
  return append(run, 'run.started', {}, at, 'running');
}

export function checkpointKnowledgeRunV1(run: KnowledgeRunV1, state: KnowledgeRunStateV1, at: number): KnowledgeRunV1 {
  validateAt(at);
  const clonedState = snapshotCborRecord(state, 'Malformed V5 run checkpoint.');
  const stateRoot = digestDomain('run-state', canonicalCbor(clonedState));
  const next = append(run, 'run.checkpointed', { stateRoot }, at, 'paused');
  return rebuild({ ...next, checkpoint: { sequence: next.sequence, stateRoot, state: clonedState } });
}

export function resumeKnowledgeRunV1(run: KnowledgeRunV1, at: number): KnowledgeRunV1 {
  const verified = snapshotAndVerifyRun(run);
  if (!verified.checkpoint) throw new Error('V5 run cannot resume without a checkpoint.');
  return appendVerified(verified, 'run.resumed', { stateRoot: verified.checkpoint.stateRoot }, at, 'running');
}

export function completeKnowledgeRunV1(run: KnowledgeRunV1, result: KnowledgeRunStateV1 = {}, at: number): KnowledgeRunV1 {
  const clonedResult = snapshotCborRecord(result, 'Malformed V5 run completion result.');
  return append(run, 'run.completed', clonedResult, at, 'completed');
}

export function failKnowledgeRunV1(run: KnowledgeRunV1, error: string, at: number): KnowledgeRunV1 {
  if (typeof error !== 'string' || !error.trim()) throw new Error('V5 run failure message must be non-empty.');
  return append(run, 'run.failed', { error }, at, 'failed');
}

export function verifyKnowledgeRunV1(run: KnowledgeRunV1): void {
  snapshotAndVerifyRun(run);
}

export function serializeKnowledgeRunV1(run: KnowledgeRunV1): Uint8Array {
  const verified = snapshotAndVerifyRun(run);
  return canonicalCbor(runToCbor(verified));
}

export function deserializeKnowledgeRunV1(bytes: Uint8Array): KnowledgeRunV1 {
  const snappedBytes = snapshotUint8Array(bytes, 'Malformed V5 durable run bytes.');
  const value = asRecord(decodeCanonicalCbor(snappedBytes));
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
  const verified = snapshotAndVerifyRun(run);
  if (!bytesEqual(canonicalCbor(runToCbor(verified)), snappedBytes)) throw new Error('Non-canonical V5 durable run.');
  return verified;
}

function snapshotAndVerifyRun(run: KnowledgeRunV1): KnowledgeRunV1 {
  if (!isPlainRecord(run) || !hasAllowedKeys(run, RUN_REQUIRED_KEYS, RUN_OPTIONAL_KEYS)) {
    throw new Error('Malformed V5 durable run.');
  }
  const version = readOwn(run, 'version');
  const runId = readOwn(run, 'runId');
  const agentId = readOwn(run, 'agentId');
  const imageStateRoot = readOwn(run, 'imageStateRoot');
  const inputRoot = readOwn(run, 'inputRoot');
  const createdAt = readOwn(run, 'createdAt');
  const updatedAt = readOwn(run, 'updatedAt');
  const runStatus = readOwn(run, 'status');
  const sequence = readOwn(run, 'sequence');
  const rawEvents = readOwn(run, 'events');
  const hasCheckpoint = hasOwn(run, 'checkpoint');
  const rawCheckpoint = hasCheckpoint ? readOwn(run, 'checkpoint') : undefined;
  const runRoot = readOwn(run, 'runRoot');

  if (
    version !== 1 ||
    !isDigest(runId) ||
    typeof agentId !== 'string' ||
    !agentId.trim() ||
    !isDigest(imageStateRoot) ||
    !isDigest(inputRoot) ||
    !isDigest(runRoot) ||
    !isNonNegativeSafeInteger(createdAt) ||
    !isNonNegativeSafeInteger(updatedAt) ||
    !isNonNegativeSafeInteger(sequence) ||
    !['pending', 'running', 'paused', 'completed', 'failed'].includes(runStatus as string) ||
    !Array.isArray(rawEvents)
  ) {
    throw new Error('Malformed V5 durable run.');
  }

  const expectedRunId = digestDomain('run-id', canonicalCbor({ agentId, createdAt, imageStateRoot, inputRoot, version: 1 } as unknown as CborValue));
  if (runId !== expectedRunId) throw new Error('V5 durable run identity mismatch.');

  const eventCount = rawEvents.length;
  if (sequence !== eventCount) throw new Error('Malformed V5 durable run sequence.');

  let status: KnowledgeRunStatusV1 = 'pending';
  let lastAt = createdAt;
  let latestCheckpoint: { sequence: number; stateRoot: Digest } | undefined;
  const snappedEvents: KnowledgeRunEventV1[] = [];

  for (let index = 0; index < eventCount; index++) {
    if (!hasOwn(rawEvents, String(index))) throw new Error('Malformed V5 run journal.');
    const rawEvent = rawEvents[index];
    if (rawEvents.length !== eventCount) throw new Error('Malformed V5 run journal.');
    const event = snapshotAndValidateEvent(rawEvent, runId, index + 1);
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
    } else if (event.kind === 'run.completed' && (status === 'running' || status === 'paused')) {
      status = 'completed';
    } else if (event.kind === 'run.failed' && (status === 'running' || status === 'paused')) {
      if (!hasExactKeys(event.payload, ['error']) || typeof event.payload.error !== 'string' || !event.payload.error.trim()) throw new Error('V5 run failure message must be non-empty.');
      status = 'failed';
    } else {
      throw new Error('Invalid V5 run state transition.');
    }
    snappedEvents.push(event);
  }

  if (updatedAt !== lastAt) throw new Error('V5 run updatedAt does not match journal.');
  if (status !== runStatus) throw new Error('V5 run status does not match its journal.');

  let snappedCheckpoint: KnowledgeRunCheckpointV1 | undefined;
  if (latestCheckpoint === undefined) {
    if (rawCheckpoint !== undefined) throw new Error('V5 run checkpoint journal mismatch.');
  } else {
    if (!isPlainRecord(rawCheckpoint) || !hasExactKeys(rawCheckpoint, CHECKPOINT_KEYS)) {
      throw new Error('Malformed V5 run checkpoint.');
    }
    const cpSeq = readOwn(rawCheckpoint, 'sequence');
    const cpStateRoot = readOwn(rawCheckpoint, 'stateRoot');
    const cpRawState = readOwn(rawCheckpoint, 'state');
    if (!isNonNegativeSafeInteger(cpSeq) || cpSeq < 1 || cpSeq > sequence || !isDigest(cpStateRoot)) {
      throw new Error('Malformed V5 run checkpoint.');
    }
    const cpState = snapshotCborRecord(cpRawState, 'Malformed V5 run checkpoint.');
    if (cpSeq !== latestCheckpoint.sequence || cpStateRoot !== latestCheckpoint.stateRoot) {
      throw new Error('V5 run checkpoint journal mismatch.');
    }
    if (digestDomain('run-state', canonicalCbor(cpState)) !== cpStateRoot) {
      throw new Error('Malformed V5 run checkpoint.');
    }
    snappedCheckpoint = { sequence: cpSeq, stateRoot: cpStateRoot, state: cpState };
  }

  const verifiedRun: KnowledgeRunV1 = {
    version: 1,
    runId,
    agentId,
    imageStateRoot,
    inputRoot,
    createdAt,
    updatedAt,
    status: runStatus as KnowledgeRunStatusV1,
    sequence,
    events: snappedEvents,
    ...(snappedCheckpoint ? { checkpoint: snappedCheckpoint } : {}),
    runRoot,
  };
  if (runRoot !== computeRunRoot(verifiedRun)) throw new Error('V5 durable run root mismatch.');
  return verifiedRun;
}

function snapshotAndValidateEvent(rawEvent: unknown, runId: Digest, sequence: number): KnowledgeRunEventV1 {
  if (!isPlainRecord(rawEvent) || !hasExactKeys(rawEvent, EVENT_KEYS)) {
    throw new Error('Malformed V5 run journal.');
  }
  const version = readOwn(rawEvent, 'version');
  const id = readOwn(rawEvent, 'id');
  const eventRunId = readOwn(rawEvent, 'runId');
  const eventSeq = readOwn(rawEvent, 'sequence');
  const kind = readOwn(rawEvent, 'kind');
  const at = readOwn(rawEvent, 'at');
  const rawPayload = readOwn(rawEvent, 'payload');
  if (
    version !== 1 ||
    eventRunId !== runId ||
    eventSeq !== sequence ||
    typeof kind !== 'string' ||
    !isNonNegativeSafeInteger(at) ||
    !isDigest(id)
  ) {
    throw new Error('Malformed V5 run journal.');
  }
  let payload: Record<string, CborValue>;
  try {
    payload = snapshotCborRecord(rawPayload, 'Malformed V5 run journal.');
  } catch {
    throw new Error('Malformed V5 run journal.');
  }
  const expectedId = digestDomain('run-event', canonicalCbor({ at, kind, payload, runId: eventRunId, sequence: eventSeq, version: 1 } as unknown as CborValue));
  if (expectedId !== id) throw new Error('Malformed V5 run journal.');
  return {
    version: 1,
    id,
    runId: eventRunId,
    sequence: eventSeq,
    kind: kind as KnowledgeRunEventKindV1,
    at,
    payload,
  };
}

function append(run: KnowledgeRunV1, kind: KnowledgeRunEventKindV1, payload: Record<string, CborValue>, at: number, status: KnowledgeRunStatusV1): KnowledgeRunV1 {
  return appendVerified(snapshotAndVerifyRun(run), kind, payload, at, status);
}

function appendVerified(run: KnowledgeRunV1, kind: KnowledgeRunEventKindV1, payload: Record<string, CborValue>, at: number, status: KnowledgeRunStatusV1): KnowledgeRunV1 {
  validateAt(at);
  if (at < run.updatedAt) throw new Error('V5 run event time cannot move backwards.');
  const allowed = run.status === 'pending' && kind === 'run.started' || run.status === 'running' && ['run.checkpointed', 'run.completed', 'run.failed'].includes(kind) || run.status === 'paused' && ['run.resumed', 'run.failed'].includes(kind);
  if (!allowed) throw new Error(`Invalid V5 run transition: ${run.status} -> ${kind}.`);
  const eventBody = { at, kind, payload, runId: run.runId, sequence: run.sequence + 1, version: 1 as const };
  const event: KnowledgeRunEventV1 = { ...eventBody, id: digestDomain('run-event', canonicalCbor(eventBody as unknown as CborValue)) };
  return rebuild({ ...run, status, sequence: run.sequence + 1, updatedAt: at, events: [...run.events, event] });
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
const OBJECT_TO_STRING = Object.prototype.toString;
const BRAND_CHECKS: readonly ((value: object) => void)[] = [
  (v) => Date.prototype.getTime.call(v),
  (v) => RegExp.prototype.exec.call(v, ''),
  (v) => Map.prototype.has.call(v, undefined),
  (v) => Set.prototype.has.call(v, undefined),
  (v) => WeakMap.prototype.has.call(v, {}),
  (v) => WeakSet.prototype.has.call(v, {}),
  (v) => Number.prototype.valueOf.call(v),
  (v) => String.prototype.valueOf.call(v),
  (v) => Boolean.prototype.valueOf.call(v),
  (v) => BigInt.prototype.valueOf.call(v),
  (v) => Symbol.prototype.valueOf.call(v),
];

function isIntrinsicUint8Array(value: unknown): value is Uint8Array {
  if (!value || typeof value !== 'object' || !ArrayBuffer.isView(value)) return false;
  try {
    return TYPED_ARRAY_TAG?.call(value) === 'Uint8Array';
  } catch {
    return false;
  }
}

function isArrayBuffer(value: unknown): value is ArrayBuffer {
  if (!value || typeof value !== 'object' || !ARRAY_BUFFER_BYTE_LENGTH) return false;
  try {
    ARRAY_BUFFER_BYTE_LENGTH.call(value);
    return true;
  } catch {
    return false;
  }
}

function isSharedArrayBuffer(value: unknown): value is SharedArrayBuffer {
  if (!value || typeof value !== 'object' || !SHARED_ARRAY_BUFFER_BYTE_LENGTH) return false;
  try {
    SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value);
    return true;
  } catch {
    return false;
  }
}

function isDetachedArrayBuffer(buffer: ArrayBuffer): boolean {
  if (ARRAY_BUFFER_DETACHED) {
    try {
      if (ARRAY_BUFFER_DETACHED.call(buffer) === true) return true;
    } catch {
      return true;
    }
  }
  try {
    new Uint8Array(buffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function snapshotUint8Array(value: unknown, errorMessage: string): Uint8Array {
  if (!isIntrinsicUint8Array(value) || !TYPED_ARRAY_BUFFER || !TYPED_ARRAY_BYTE_OFFSET || !TYPED_ARRAY_BYTE_LENGTH) {
    throw new Error(errorMessage);
  }
  let buffer: ArrayBufferLike;
  let byteOffset: number;
  let byteLength: number;
  try {
    buffer = TYPED_ARRAY_BUFFER.call(value);
    byteOffset = TYPED_ARRAY_BYTE_OFFSET.call(value);
    byteLength = TYPED_ARRAY_BYTE_LENGTH.call(value);
  } catch {
    throw new Error(errorMessage);
  }
  if (isArrayBuffer(buffer)) {
    if (isDetachedArrayBuffer(buffer)) throw new Error(errorMessage);
  } else if (!isSharedArrayBuffer(buffer)) {
    throw new Error(errorMessage);
  }
  const copy = new Uint8Array(byteLength);
  copy.set(new Uint8Array(buffer, byteOffset, byteLength));
  return copy;
}

function hasExoticInternalSlot(value: object): boolean {
  if (ArrayBuffer.isView(value) || isArrayBuffer(value) || isSharedArrayBuffer(value)) return true;
  const isErrorFn = (Error as unknown as { isError?: (input: unknown) => boolean }).isError;
  if (typeof isErrorFn === 'function' && isErrorFn(value)) return true;
  if (!hasOwn(value, Symbol.toStringTag)) {
    const tag = OBJECT_TO_STRING.call(value);
    if (tag !== '[object Object]') return true;
  }
  for (const check of BRAND_CHECKS) {
    try {
      check(value);
      return true;
    } catch {
      // Expected TypeError for plain objects.
    }
  }
  return false;
}

function validateBase(agentId: unknown, imageStateRoot: unknown, at: unknown): void {
  if (typeof agentId !== 'string' || !agentId.trim()) throw new Error('V5 run agent ID must be non-empty.');
  if (!isDigest(imageStateRoot)) throw new Error('V5 run image state root is invalid.');
  validateAt(at);
}
function validateAt(at: unknown): void { if (!isNonNegativeSafeInteger(at)) throw new Error('V5 run time must be a non-negative safe integer.'); }
function isNonNegativeSafeInteger(value: unknown): value is number { return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && !Object.is(value, -0); }
function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || isIntrinsicUint8Array(value)) return false;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return false;
  return !hasExoticInternalSlot(value);
}
function hasOwn(record: object, key: string | symbol): boolean { return Object.prototype.hasOwnProperty.call(record, key); }
function readOwn(record: Record<string, unknown>, key: string): unknown {
  return hasOwn(record, key) ? record[key] : undefined;
}
function hasAllowedKeys(record: Record<string, unknown>, required: readonly string[], optional: readonly string[]): boolean {
  const allowed = new Set([...required, ...optional]);
  const keys = Object.keys(record);
  const keySet = new Set(keys);
  return required.every((key) => keySet.has(key)) && keys.every((key) => allowed.has(key));
}
function hasExactKeys(record: Record<string, unknown>, required: readonly string[]): boolean { return hasAllowedKeys(record, required, []); }
function isDigest(value: unknown): value is Digest { return typeof value === 'string' && DIGEST_RE.test(value); }

function snapshotCborRecord(value: unknown, message: string): Record<string, CborValue> {
  if (!isPlainRecord(value)) throw new Error(message);
  return snapshotCborValue(value, 1, message) as Record<string, CborValue>;
}

function snapshotCborValue(value: unknown, depth: number, message: string): CborValue {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return value;
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || Object.is(value, -0)) throw new Error(message);
    return value;
  }
  if (typeof value === 'bigint') {
    if (value < MIN_CBOR_NINT || value > MAX_CBOR_UINT) throw new Error(message);
    return value;
  }
  if (isIntrinsicUint8Array(value)) return snapshotUint8Array(value, message);
  if (depth > V5_MAX_CBOR_DEPTH) throw new Error(message);
  if (Array.isArray(value)) {
    const len = value.length;
    const out: CborValue[] = new Array(len);
    for (let i = 0; i < len; i++) {
      if (!hasOwn(value, String(i))) throw new Error(message);
      const item = value[i];
      if (value.length !== len) throw new Error(message);
      out[i] = snapshotCborValue(item, depth + 1, message);
    }
    return out;
  }
  if (isPlainRecord(value)) {
    const out: Record<string, CborValue> = {};
    for (const key of Object.keys(value)) {
      Object.defineProperty(out, key, {
        value: snapshotCborValue(value[key], depth + 1, message),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return out;
  }
  throw new Error(message);
}

function cloneCborRecord(record: Record<string, CborValue>): Record<string, CborValue> {
  return snapshotCborRecord(record, 'Malformed V5 run state.');
}

function asRecord(value: CborValue): Record<string, CborValue> { if (!isPlainRecord(value)) throw new Error('Malformed V5 run record.'); return value as Record<string, CborValue>; }
function assertKeys(record: Record<string, CborValue>, required: readonly string[], optional: readonly string[]): void { if (!hasAllowedKeys(record, required, optional)) throw new Error('Malformed V5 run fields.'); }
function asString(value: CborValue | undefined): string { if (typeof value !== 'string') throw new Error('Malformed V5 run text.'); return value; }
function asVersion(value: CborValue | undefined): 1 { return asNumber(value) === 1 ? 1 : (() => { throw new Error('Unsupported V5 run version.'); })(); }
function asNumber(value: CborValue | undefined): number { if (typeof value === 'bigint') { if (value < BigInt(Number.MIN_SAFE_INTEGER) || value > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('Malformed V5 run integer.'); return Number(value); } if (typeof value !== 'number' || !Number.isSafeInteger(value) || Object.is(value, -0)) throw new Error('Malformed V5 run integer.'); return value; }
function asDigest(value: CborValue | undefined): Digest { const digest = asString(value); if (!isDigest(digest)) throw new Error('Malformed V5 run digest.'); return digest; }
function asStatus(value: CborValue | undefined): KnowledgeRunStatusV1 { const status = asString(value); if (!['pending', 'running', 'paused', 'completed', 'failed'].includes(status)) throw new Error('Malformed V5 run status.'); return status as KnowledgeRunStatusV1; }
function asEvents(value: CborValue | undefined): KnowledgeRunEventV1[] { if (!Array.isArray(value)) throw new Error('Malformed V5 run events.'); return value.map((entry) => { const event = asRecord(entry); assertKeys(event, EVENT_KEYS, []); return { version: asVersion(event.version), id: asDigest(event.id), runId: asDigest(event.runId), sequence: asNumber(event.sequence), kind: asString(event.kind) as KnowledgeRunEventKindV1, at: asNumber(event.at), payload: normalizeStateValue(asRecord(event.payload)) as Record<string, CborValue> }; }); }
function asCheckpoint(value: CborValue): KnowledgeRunCheckpointV1 { const checkpoint = asRecord(value); assertKeys(checkpoint, CHECKPOINT_KEYS, []); return { sequence: asNumber(checkpoint.sequence), stateRoot: asDigest(checkpoint.stateRoot), state: normalizeStateValue(asRecord(checkpoint.state)) as KnowledgeRunStateV1 }; }
function normalizeStateValue(value: CborValue): CborValue { if (typeof value === 'bigint' && value >= BigInt(Number.MIN_SAFE_INTEGER) && value <= BigInt(Number.MAX_SAFE_INTEGER)) return Number(value); if (Array.isArray(value)) return value.map(normalizeStateValue); if (value && typeof value === 'object' && !isIntrinsicUint8Array(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, normalizeStateValue(item)])) as unknown as CborValue; return value; }
function bytesEqual(left: Uint8Array, right: Uint8Array): boolean { return left.length === right.length && left.every((value, index) => value === right[index]); }
