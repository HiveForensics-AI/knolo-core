const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;

function isWeakRefOrFinalizationRegistry(value: object): boolean {
  if (WEAK_REF_DEREF) {
    try {
      WEAK_REF_DEREF.call(value);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, {});
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  return false;
}

import {
  V5_MAX_CBOR_DEPTH,
  canonicalCbor,
  decodeCanonicalCbor,
  digestDomain,
  type CborValue,
  type Digest,
} from './knowledge_image_v5.js';

export type KnowledgeRunStatusV1 = 'pending' | 'running' | 'paused' | 'completed' | 'failed';
export type KnowledgeRunEventKindV1 = 'run.started' | 'run.checkpointed' | 'run.resumed' | 'run.completed' | 'run.failed' | 'run.tool_called' | 'run.tool_completed';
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
  assertValidCborRecord(input, 'Malformed V5 run input.');
  return digestDomain('run-input', canonicalCbor(input));
}

export function createKnowledgeRunV1(options: CreateKnowledgeRunOptionsV1): KnowledgeRunV1 {
  if (!isPlainRecord(options)) throw new Error('Malformed V5 durable run options.');
  validateBase(options.agentId, options.imageStateRoot, options.createdAt);
  const inputRoot = knowledgeRunInputRootV1(options.input);
  const runId = digestDomain('run-id', canonicalCbor({ agentId: options.agentId, createdAt: options.createdAt, imageStateRoot: options.imageStateRoot, inputRoot, version: 1 } as unknown as CborValue));
  return rebuild({ version: 1, runId, agentId: options.agentId, imageStateRoot: options.imageStateRoot, inputRoot, createdAt: options.createdAt, updatedAt: options.createdAt, status: 'pending', sequence: 0, events: [] });
}

export function startKnowledgeRunV1(run: KnowledgeRunV1, at: number): KnowledgeRunV1 {
  return append(run, 'run.started', {}, at, 'running');
}

export function checkpointKnowledgeRunV1(run: KnowledgeRunV1, state: KnowledgeRunStateV1, at: number): KnowledgeRunV1 {
  validateAt(at);
  assertValidCborRecord(state, 'Malformed V5 run checkpoint.');
  const clonedState = cloneCborRecord(state);
  const stateRoot = digestDomain('run-state', canonicalCbor(clonedState));
  const next = append(run, 'run.checkpointed', { stateRoot }, at, 'paused');
  return rebuild({ ...next, checkpoint: { sequence: next.sequence, stateRoot, state: clonedState } });
}

export function resumeKnowledgeRunV1(run: KnowledgeRunV1, at: number): KnowledgeRunV1 {
  if (!isPlainRecord(run)) throw new Error('Malformed V5 durable run.');
  if (!run.checkpoint) throw new Error('V5 run cannot resume without a checkpoint.');
  return append(run, 'run.resumed', { stateRoot: run.checkpoint.stateRoot }, at, 'running');
}

export function completeKnowledgeRunV1(run: KnowledgeRunV1, result: KnowledgeRunStateV1 = {}, at: number): KnowledgeRunV1 {
  assertValidCborRecord(result, 'Malformed V5 run completion result.');
  return append(run, 'run.completed', cloneCborRecord(result), at, 'completed');
}

export function failKnowledgeRunV1(run: KnowledgeRunV1, error: string, at: number): KnowledgeRunV1 {
  if (typeof error !== 'string' || !error.trim()) throw new Error('V5 run failure message must be non-empty.');
  return append(run, 'run.failed', { error }, at, 'failed');
}

export function knowledgeRunToolValueDigestV1(value: unknown): Digest {
  return digestDomain('run-tool-value', canonicalCbor(asToolCbor(value, 'V5 run tool value')));
}

export function recordKnowledgeRunToolCallV1(run: KnowledgeRunV1, event: { callId: string; tool: string; inputDigest: Digest }, at: number): KnowledgeRunV1 {
  if (!isPlainRecord(event) || typeof event.callId !== 'string' || !event.callId.trim() || typeof event.tool !== 'string' || !event.tool.trim() || !isDigest(event.inputDigest)) throw new Error('Malformed V5 run tool call.');
  return append(run, 'run.tool_called', { callId: event.callId, inputDigest: event.inputDigest, tool: event.tool }, at, 'running');
}

export function recordKnowledgeRunToolResultV1(run: KnowledgeRunV1, event: { callId: string; outputDigest: Digest; status: 'ok' | 'error'; errorCode?: string }, at: number): KnowledgeRunV1 {
  if (!isPlainRecord(event) || typeof event.callId !== 'string' || !event.callId.trim() || !isDigest(event.outputDigest) || (event.status !== 'ok' && event.status !== 'error')) throw new Error('Malformed V5 run tool result.');
  const payload: Record<string, CborValue> = { callId: event.callId, outputDigest: event.outputDigest, status: event.status };
  if (event.errorCode !== undefined) {
    if (typeof event.errorCode !== 'string' || !event.errorCode.trim()) throw new Error('Malformed V5 run tool result.');
    payload.errorCode = event.errorCode;
  }
  return append(run, 'run.tool_completed', payload, at, 'running');
}

export function verifyKnowledgeRunV1(run: KnowledgeRunV1): void {
  verifyRun(run, 0);
}

/** `verifiedEvents` events at the start of the journal were verified before, so their IDs are not computed again. */
function verifyRun(run: KnowledgeRunV1, verifiedEvents: number): void {
  if (!isPlainRecord(run) || !hasAllowedKeys(run, RUN_REQUIRED_KEYS, RUN_OPTIONAL_KEYS) || run.version !== 1 || !isDigest(run.runId) || typeof run.agentId !== 'string' || !run.agentId.trim() || !isDigest(run.imageStateRoot) || !isDigest(run.inputRoot) || !isDigest(run.runRoot) || !isNonNegativeSafeInteger(run.createdAt) || !isNonNegativeSafeInteger(run.updatedAt) || !isNonNegativeSafeInteger(run.sequence) || !['pending', 'running', 'paused', 'completed', 'failed'].includes(run.status) || !Array.isArray(run.events)) throw new Error('Malformed V5 durable run.');
  const expectedRunId = digestDomain('run-id', canonicalCbor({ agentId: run.agentId, createdAt: run.createdAt, imageStateRoot: run.imageStateRoot, inputRoot: run.inputRoot, version: 1 } as unknown as CborValue));
  if (run.runId !== expectedRunId) throw new Error('V5 durable run identity mismatch.');
  if (run.sequence !== run.events.length) throw new Error('Malformed V5 durable run sequence.');
  let status: KnowledgeRunStatusV1 = 'pending';
  let lastAt = run.createdAt;
  let latestCheckpoint: { sequence: number; stateRoot: Digest } | undefined;
  const openCalls = new Set<string>();
  const seenCalls = new Set<string>();
  for (let index = 0; index < run.events.length; index++) {
    const event = run.events[index];
    if (!hasOwn(run.events, String(index)) || (index >= verifiedEvents && !validEvent(event, run.runId, index + 1))) throw new Error('Malformed V5 run journal.');
    if (event.at < lastAt) throw new Error('V5 run event time cannot move backwards.');
    lastAt = event.at;
    if (event.kind === 'run.started' && status === 'pending') {
      if (!hasExactKeys(event.payload, [])) throw new Error('Malformed V5 run start event.');
      status = 'running';
    } else if (event.kind === 'run.tool_called' && status === 'running') {
      if (!hasExactKeys(event.payload, ['callId', 'inputDigest', 'tool']) || typeof event.payload.callId !== 'string' || !event.payload.callId.trim() || typeof event.payload.tool !== 'string' || !event.payload.tool.trim() || !isDigest(event.payload.inputDigest)) throw new Error('Malformed V5 run tool call.');
      if (seenCalls.has(event.payload.callId)) throw new Error('V5 run tool call id is duplicated.');
      seenCalls.add(event.payload.callId);
      openCalls.add(event.payload.callId);
    } else if (event.kind === 'run.tool_completed' && status === 'running') {
      const keys = Object.keys(event.payload).sort().join(',');
      if ((keys !== 'callId,outputDigest,status' && keys !== 'callId,errorCode,outputDigest,status') || typeof event.payload.callId !== 'string' || !event.payload.callId.trim() || !isDigest(event.payload.outputDigest) || (event.payload.status !== 'ok' && event.payload.status !== 'error') || (event.payload.errorCode !== undefined && (typeof event.payload.errorCode !== 'string' || !event.payload.errorCode.trim()))) throw new Error('Malformed V5 run tool result.');
      if (!openCalls.has(event.payload.callId)) throw new Error('V5 run tool result has no matching call.');
      openCalls.delete(event.payload.callId);
    } else if (event.kind === 'run.checkpointed' && status === 'running') {
      if (openCalls.size > 0) throw new Error('V5 run cannot checkpoint with an unfinished tool call.');
      if (!hasExactKeys(event.payload, ['stateRoot']) || !isDigest(event.payload.stateRoot)) throw new Error('Malformed V5 run checkpoint event.');
      latestCheckpoint = { sequence: event.sequence, stateRoot: event.payload.stateRoot };
      status = 'paused';
    } else if (event.kind === 'run.resumed' && status === 'paused') {
      if (!latestCheckpoint || !hasExactKeys(event.payload, ['stateRoot']) || event.payload.stateRoot !== latestCheckpoint.stateRoot) throw new Error('V5 run resume event does not match latest checkpoint.');
      status = 'running';
    } else if (event.kind === 'run.completed' && (status === 'running' || status === 'paused')) {
      if (openCalls.size > 0) throw new Error('V5 run cannot complete with an unfinished tool call.');
      status = 'completed';
    } else if (event.kind === 'run.failed' && (status === 'running' || status === 'paused')) {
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
  if (!ownedRuns.has(run)) verifyKnowledgeRunV1(run);
  return canonicalCbor(runToCbor(run));
}

export function deserializeKnowledgeRunV1(bytes: Uint8Array): KnowledgeRunV1 {
  if (!(bytes instanceof Uint8Array)) throw new Error('Malformed V5 durable run bytes.');
  const value = asRecord(decodeCanonicalCbor(bytes));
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
  verifyKnowledgeRunV1(run);
  if (!bytesEqual(canonicalCbor(runToCbor(run)), bytes)) throw new Error('Non-canonical V5 durable run.');
  return run;
}

// Runs that a durable store holds. Each was verified when the store took it, and
// callers only get copies, so the functions above do not verify it again.
const ownedRuns = new WeakSet<KnowledgeRunV1>();

/** Internal, for the durable run store: `run` is verified, and nobody but the store can reach it. */
export function ownKnowledgeRunV1(run: KnowledgeRunV1): KnowledgeRunV1 {
  ownedRuns.add(run);
  return run;
}

/**
 * Internal, for the durable run store: owns the run that one of the functions
 * above made from the owned run `current`. The earlier events were verified
 * before. The new event and the checkpoint are read back from their canonical
 * bytes and checked, and so are the journal order and the roots.
 */
export function ownKnowledgeRunStepV1(current: KnowledgeRunV1, next: KnowledgeRunV1): KnowledgeRunV1 {
  const { checkpoint, runRoot, ...body } = next;
  const added = next.events.slice(current.events.length).map(eventToCbor);
  const run: KnowledgeRunV1 = {
    ...body,
    events: [...current.events, ...asEvents(decodeCanonicalCbor(canonicalCbor(added)))],
    ...(checkpoint ? { checkpoint: asCheckpoint(decodeCanonicalCbor(canonicalCbor(checkpoint as unknown as CborValue))) } : {}),
    runRoot,
  };
  verifyRun(run, current.events.length);
  return ownKnowledgeRunV1(run);
}

function append(run: KnowledgeRunV1, kind: KnowledgeRunEventKindV1, payload: Record<string, CborValue>, at: number, status: KnowledgeRunStatusV1): KnowledgeRunV1 {
  if (!ownedRuns.has(run)) verifyKnowledgeRunV1(run);
  validateAt(at);
  if (at < run.updatedAt) throw new Error('V5 run event time cannot move backwards.');
  const allowed = run.status === 'pending' && kind === 'run.started' || run.status === 'running' && ['run.checkpointed', 'run.completed', 'run.failed', 'run.tool_called', 'run.tool_completed'].includes(kind) || run.status === 'paused' && ['run.resumed', 'run.completed', 'run.failed'].includes(kind);
  if (!allowed) throw new Error(`Invalid V5 run transition: ${run.status} -> ${kind}.`);
  const openCalls = openToolCallIds(run);
  if ((kind === 'run.checkpointed' || kind === 'run.completed') && openCalls.size > 0) throw new Error('V5 run cannot checkpoint or complete with an unfinished tool call.');
  if (kind === 'run.tool_called' && typeof payload.callId === 'string' && seenToolCallIds(run).has(payload.callId)) throw new Error('V5 run tool call id is duplicated.');
  if (kind === 'run.tool_completed' && (typeof payload.callId !== 'string' || !openCalls.has(payload.callId))) throw new Error('V5 run tool result has no matching call.');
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

function validEvent(event: KnowledgeRunEventV1, runId: Digest, sequence: number): boolean { return isPlainRecord(event) && hasExactKeys(event, EVENT_KEYS) && event.version === 1 && event.runId === runId && event.sequence === sequence && typeof event.kind === 'string' && isNonNegativeSafeInteger(event.at) && isValidCborRecord(event.payload) && isDigest(event.id) && digestDomain('run-event', canonicalCbor({ at: event.at, kind: event.kind, payload: event.payload, runId: event.runId, sequence: event.sequence, version: 1 } as unknown as CborValue)) === event.id; }
function validateBase(agentId: string, imageStateRoot: Digest, at: number): void { if (typeof agentId !== 'string' || !agentId.trim()) throw new Error('V5 run agent ID must be non-empty.'); if (!isDigest(imageStateRoot)) throw new Error('V5 run image state root is invalid.'); validateAt(at); }
function validateAt(at: number): void { if (!isNonNegativeSafeInteger(at)) throw new Error('V5 run time must be a non-negative safe integer.'); }
function isNonNegativeSafeInteger(value: unknown): value is number { return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && !Object.is(value, -0); }
function isPlainRecord(value: unknown): value is Record<string, unknown> { if (!value || typeof value !== 'object' || Array.isArray(value) || value instanceof Uint8Array) return false; const proto = Object.getPrototypeOf(value); return (proto === Object.prototype || proto === null) && !isWeakRefOrFinalizationRegistry(value); }
function hasOwn(record: object, key: string): boolean { return Object.prototype.hasOwnProperty.call(record, key); }
function hasAllowedKeys(record: Record<string, unknown>, required: readonly string[], optional: readonly string[]): boolean { const allowed = new Set([...required, ...optional]); const keys = Object.keys(record); return required.every((key) => hasOwn(record, key)) && keys.every((key) => allowed.has(key)); }
function hasExactKeys(record: Record<string, unknown>, required: readonly string[]): boolean { return hasAllowedKeys(record, required, []); }
function isDigest(value: unknown): value is Digest { return typeof value === 'string' && DIGEST_RE.test(value); }
function isValidCborRecord(value: unknown): value is Record<string, CborValue> { return isPlainRecord(value) && isValidCborValue(value, 1); }
function assertValidCborRecord(value: unknown, message: string): asserts value is KnowledgeRunStateV1 { if (!isValidCborRecord(value)) throw new Error(message); }
function isValidCborValue(value: unknown, depth: number): boolean { if (value === null || typeof value === 'boolean' || typeof value === 'string') return true; if (typeof value === 'number') return Number.isSafeInteger(value); if (typeof value === 'bigint') return value >= MIN_CBOR_NINT && value <= MAX_CBOR_UINT; if (value instanceof Uint8Array) return true; if (depth > V5_MAX_CBOR_DEPTH) return false; if (Array.isArray(value)) { for (let i = 0; i < value.length; i++) { if (!hasOwn(value, String(i)) || !isValidCborValue(value[i], depth + 1)) return false; } return true; } if (isPlainRecord(value)) { for (const key of Object.keys(value)) { if (!isValidCborValue(value[key], depth + 1)) return false; } return true; } return false; }
function cloneCborRecord(record: Record<string, CborValue>): Record<string, CborValue> { return cloneCborValue(record) as Record<string, CborValue>; }
function cloneCborValue(value: CborValue): CborValue { if (value instanceof Uint8Array) return Uint8Array.from(value); if (Array.isArray(value)) return value.map((item) => cloneCborValue(item)); if (value && typeof value === 'object') { const out: Record<string, CborValue> = {}; for (const [key, item] of Object.entries(value)) { Object.defineProperty(out, key, { value: cloneCborValue(item), enumerable: true, writable: true, configurable: true }); } return out; } return value; }
function asRecord(value: CborValue): Record<string, CborValue> { if (!value || typeof value !== 'object' || Array.isArray(value) || value instanceof Uint8Array) throw new Error('Malformed V5 run record.'); return value as Record<string, CborValue>; }
function assertKeys(record: Record<string, CborValue>, required: readonly string[], optional: readonly string[]): void { if (!hasAllowedKeys(record, required, optional)) throw new Error('Malformed V5 run fields.'); }
function asString(value: CborValue | undefined): string { if (typeof value !== 'string') throw new Error('Malformed V5 run text.'); return value; }
function asVersion(value: CborValue | undefined): 1 { return asNumber(value) === 1 ? 1 : (() => { throw new Error('Unsupported V5 run version.'); })(); }
function asNumber(value: CborValue | undefined): number { if (typeof value === 'bigint') { if (value < BigInt(Number.MIN_SAFE_INTEGER) || value > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('Malformed V5 run integer.'); return Number(value); } if (typeof value !== 'number' || !Number.isSafeInteger(value)) throw new Error('Malformed V5 run integer.'); return value; }
function asDigest(value: CborValue | undefined): Digest { const digest = asString(value); if (!isDigest(digest)) throw new Error('Malformed V5 run digest.'); return digest; }
function asStatus(value: CborValue | undefined): KnowledgeRunStatusV1 { const status = asString(value); if (!['pending', 'running', 'paused', 'completed', 'failed'].includes(status)) throw new Error('Malformed V5 run status.'); return status as KnowledgeRunStatusV1; }
function asEvents(value: CborValue | undefined): KnowledgeRunEventV1[] { if (!Array.isArray(value)) throw new Error('Malformed V5 run events.'); return value.map((entry) => { const event = asRecord(entry); assertKeys(event, EVENT_KEYS, []); return { version: asVersion(event.version), id: asDigest(event.id), runId: asDigest(event.runId), sequence: asNumber(event.sequence), kind: asString(event.kind) as KnowledgeRunEventKindV1, at: asNumber(event.at), payload: normalizeStateValue(asRecord(event.payload)) as Record<string, CborValue> }; }); }
function asCheckpoint(value: CborValue): KnowledgeRunCheckpointV1 { const checkpoint = asRecord(value); assertKeys(checkpoint, CHECKPOINT_KEYS, []); return { sequence: asNumber(checkpoint.sequence), stateRoot: asDigest(checkpoint.stateRoot), state: normalizeStateValue(asRecord(checkpoint.state)) as KnowledgeRunStateV1 }; }
function normalizeStateValue(value: CborValue): CborValue { if (typeof value === 'bigint' && value >= BigInt(Number.MIN_SAFE_INTEGER) && value <= BigInt(Number.MAX_SAFE_INTEGER)) return Number(value); if (Array.isArray(value)) return value.map(normalizeStateValue); if (value && typeof value === 'object' && !(value instanceof Uint8Array)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, normalizeStateValue(item)])) as unknown as CborValue; return value; }
function bytesEqual(left: Uint8Array, right: Uint8Array): boolean { return left.length === right.length && left.every((value, index) => value === right[index]); }
function asToolCbor(value: unknown, label: string): CborValue { if (value === null || typeof value === 'boolean' || typeof value === 'string') return value; if (typeof value === 'number') { if (!Number.isSafeInteger(value) || Object.is(value, -0)) throw new Error(`${label} must be a safe integer.`); return value; } if (value instanceof Uint8Array) return value; if (Array.isArray(value)) return value.map((item) => asToolCbor(item, label)); if (isPlainRecord(value)) { const out: Record<string, CborValue> = {}; for (const key of Object.keys(value)) out[key] = asToolCbor(value[key], label); return out; } throw new Error(`${label} is not a canonical V5 value.`); }
function seenToolCallIds(run: KnowledgeRunV1): Set<string> { const seen = new Set<string>(); for (const event of run.events) { if (event.kind === 'run.tool_called' && typeof event.payload.callId === 'string') seen.add(event.payload.callId); } return seen; }
function openToolCallIds(run: KnowledgeRunV1): Set<string> { const open = new Set<string>(); for (const event of run.events) { if (event.kind === 'run.tool_called' && typeof event.payload.callId === 'string') open.add(event.payload.callId); if (event.kind === 'run.tool_completed' && typeof event.payload.callId === 'string') open.delete(event.payload.callId); } return open; }
