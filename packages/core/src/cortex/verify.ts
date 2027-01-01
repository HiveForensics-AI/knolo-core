import { evaluateCortexKar } from './kar.js';
import { retrieveV4AsCore628 } from './retrieve.js';
import { createCortexSession, type CortexSession } from './session.js';
import {
  createCortexSnapshotCache,
  hasOwnSnapshotField,
  MAX_TRACE_SNAPSHOT_NODES,
  normalizeCortexError,
  snapshotCortexJson,
} from './snapshot.js';
import type { CortexTraceV1, CortexVerification } from './types.js';
import { validateCortexTrace } from './validate.js';
import { replayHashBeforeSortedPlans } from './replay_compat.js';
import { retrieveHits, type CortexRetrieval } from './retrieve.js';

/**
 * Recompute roots, evidence identity, retrieval receipts, and KAR refs.
 * A successful result means the trace matches the image. It does not mean the answer is true.
 */
export async function verifyCortexAnswer(input: {
  image: Uint8Array | ArrayBuffer;
  graph?: unknown;
  question: string;
  result: unknown;
  retriever?: CortexSession['retriever'];
  queryEmbedding?: Float32Array;
}): Promise<CortexVerification> {
  try {
    if (!isPlainRecord(input)) {
      return { ok: false, code: 'CORTEX_TRACE_INVALID', message: 'Verification input must be a plain object.' };
    }
    // Read each input field once from own properties and isolate the untrusted
    // trace in a single-read null-prototype snapshot before async awaits so
    // getter traps, prototype pollution, or concurrent mutations cannot swap
    // rounds, evidence, or receipts after validateCortexTrace runs.
    const rawImage = hasOwnSnapshotField(input, 'image') ? input.image : undefined;
    const graph = hasOwnSnapshotField(input, 'graph') ? input.graph : undefined;
    const question = hasOwnSnapshotField(input, 'question') ? input.question : undefined;
    const rawResult = hasOwnSnapshotField(input, 'result') ? input.result : undefined;
    const retriever = hasOwnSnapshotField(input, 'retriever')
      ? (input.retriever as CortexSession['retriever'])
      : undefined;
    const rawQueryEmbedding = hasOwnSnapshotField(input, 'queryEmbedding')
      ? input.queryEmbedding
      : undefined;
    if (retriever !== undefined && typeof retriever !== 'function') {
      return { ok: false, code: 'CORTEX_POLICY_INVALID', message: 'Verification retriever must be a function.' };
    }
    const queryEmbedding = snapshotQueryEmbedding(rawQueryEmbedding);
    if (queryEmbedding === null) {
      return {
        ok: false,
        code: 'CORTEX_TRACE_INVALID',
        message: 'Verification queryEmbedding must be a non-detached Float32Array of finite numbers.',
      };
    }
    const image = snapshotImageBytes(rawImage);
    if (image === null) {
      return {
        ok: false,
        code: 'CORTEX_IMAGE_INVALID',
        message: 'Verification image must be a non-detached Uint8Array or ArrayBuffer.',
      };
    }
    const traceSnapshot = snapshotCortexJson(
      rawResult,
      'trace',
      createCortexSnapshotCache(),
      MAX_TRACE_SNAPSHOT_NODES
    ) as CortexTraceV1;
    const trace = validateCortexTrace(traceSnapshot);
    if (typeof question !== 'string' || question.trim().replace(/\s+/gu, ' ') !== trace.question) {
      return { ok: false, code: 'CORTEX_ROOT_MISMATCH', message: 'Question does not match the trace.' };
    }
    const session = await createCortexSession({
      image,
      graph,
      retriever,
      policy: trace.policy,
      ...(trace.karPlan !== undefined ? { plan: trace.karPlan } : {}),
    });
    if (!sameImage(session.image, trace.image)) {
      return { ok: false, code: 'CORTEX_IMAGE_INVALID', message: 'Mounted image identity does not match the trace.' };
    }
    if ((trace.karEvaluations?.length ?? 0) > 0 && graph === undefined) {
      return { ok: false, code: 'CORTEX_KAR_UNBOUND', message: 'KAR references require the graph.' };
    }
    const replayRound = createRoundReplay(session, trace.policy, retriever, queryEmbedding);
    const selected = new Map<string, { score: number; excerpt: string; sourceDigest: string; source?: string }>();
    for (const round of trace.rounds) {
      const retrieved = await replayRound(round);
      const ids = retrieved.hits.map((hit) => hit.id);
      if (ids.join('\u0001') !== round.lexicalHitIds.join('\u0001') || !sameReceipt(retrieved, round.queryReceipt)) {
        return { ok: false, code: 'CORTEX_RECEIPT_MISMATCH', message: `Retrieval round ${round.round} does not replay.` };
      }
      const hits = new Map(retrieved.hits.map((hit) => [hit.id, hit]));
      for (const id of round.selectedIds) {
        if (!sameStringList(ids, round.lexicalHitIds)) {
          return { ok: false, code: 'CORTEX_RECEIPT_MISMATCH', message: `Retrieval round ${round.round} does not replay.` };
        }
        const hit = hits.get(id);
        if (!hit) {
          return { ok: false, code: 'CORTEX_EVIDENCE_UNBOUND', message: `Selected id ${id} was not retrieved in round ${round.round}.` };
        }
        if (!selected.has(id)) selected.set(id, hit);
      }
    }
    for (const evidence of trace.selectedEvidence) {
      const hit = selected.get(evidence.id);
      if (!hit) {
        return { ok: false, code: 'CORTEX_EVIDENCE_UNBOUND', message: `Evidence ${evidence.id} was not selected by a replayed round.` };
      }
      if (hit.sourceDigest !== evidence.sourceDigest || hit.excerpt !== evidence.excerpt || (hit.source ?? '') !== (evidence.source ?? '')) {
        return { ok: false, code: 'CORTEX_EVIDENCE_UNBOUND', message: `Evidence ${evidence.id} does not match the replayed hit.` };
      }
      if (!Number.isFinite(hit.score) || !Object.is(hit.score, evidence.score)) {
        return { ok: false, code: 'CORTEX_EVIDENCE_UNBOUND', message: `Evidence ${evidence.id} score does not match retrieval.` };
      }
    }
    if (trace.karEvaluations && trace.karEvaluations.length > 0) {
      for (const ref of trace.karEvaluations) {
        const actual = evaluateCortexKar(session, ref.proposition);
        if (actual.status !== ref.status || actual.karRoot !== ref.karRoot || actual.evidenceSetRoot !== ref.evidenceSetRoot || actual.planDigest !== ref.planDigest) {
          return { ok: false, code: 'CORTEX_KAR_UNBOUND', message: 'KAR reference does not match a fresh evaluation.' };
        }
      }
    }
    return {
      ok: true,
      traceRoot: trace.receipt.traceRoot,
      answerRoot: trace.receipt.answerRoot,
      evidenceRoot: trace.receipt.evidenceRoot,
    };
  } catch (error) {
    const normalized = normalizeCortexError(error, 'Trace verification failed.', 'trace');
    return { ok: false, code: normalized.code, message: normalized.message };
  }
}

function sameImage(actual: CortexTraceV1['image'], expected: CortexTraceV1['image']): boolean {
  return actual.kind === expected.kind
    && actual.stateRoot === expected.stateRoot
    && actual.commitDigest === expected.commitDigest
    && actual.knowledgeRoot === expected.knowledgeRoot;
}

function sameReceipt(
  { receipt: actual, v4Receipt }: CortexRetrieval,
  expected: CortexTraceV1['rounds'][number]['queryReceipt']
): boolean {
  // Compare fields directly: JSON.stringify would honour a toJSON supplied by
  // the trace and could serialize a different receipt than the one stored.
  if (!expected || typeof expected !== 'object' || Array.isArray(expected)) {
    return false;
  }
  if (
    actual.kind !== expected.kind ||
    actual.normalizedQuery !== expected.normalizedQuery
  ) {
    return false;
  }
  if (actual.kind === 'v4-receipt') {
    return (
      expected.kind === 'v4-receipt' &&
      actual.packDigest === expected.packDigest &&
      // Core 6.2.6 and earlier wrote another replay hash for the same receipt.
      (actual.replayHash === expected.replayHash ||
        (v4Receipt !== undefined &&
          replayHashBeforeSortedPlans(v4Receipt) === expected.replayHash))
    );
  }
  if (actual.kind === 'v5-result') {
    return (
      expected.kind === 'v5-result' &&
      actual.planRoot === expected.planRoot &&
      actual.resultRoot === expected.resultRoot &&
      actual.stateRoot === expected.stateRoot
    );
  }
  return (
    expected.kind === 'host-retriever' &&
    actual.retrieverRoot === expected.retrieverRoot
  );
}

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const TYPED_ARRAY_PROTO = OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype);
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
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
const DATA_VIEW_BUFFER = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'buffer'
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

function hasBuiltinBrand(value: object): boolean {
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  if (value instanceof Error) return true;
  try {
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  try { REFLECT_APPLY(DATE_GET_TIME, value, []); return true; } catch { /* not Date */ }
  try { REFLECT_APPLY(MAP_HAS, value, [undefined]); return true; } catch { /* not Map */ }
  try { REFLECT_APPLY(SET_HAS, value, [undefined]); return true; } catch { /* not Set */ }
  try { REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]); return true; } catch { /* not WeakMap */ }
  try { REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]); return true; } catch { /* not WeakSet */ }
  try { REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]); return true; } catch { /* not Promise */ }
  if (REGEXP_SOURCE) {
    try { REFLECT_APPLY(REGEXP_SOURCE, value, []); return true; } catch { /* not RegExp */ }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try { REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []); return true; } catch { /* not ArrayBuffer */ }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try { REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []); return true; } catch { /* not SharedArrayBuffer */ }
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined) return true;
    } catch { /* not TypedArray */ }
  }
  if (DATA_VIEW_BUFFER) {
    try { REFLECT_APPLY(DATA_VIEW_BUFFER, value, []); return true; } catch { /* not DataView */ }
  }
  if (WEAK_REF_DEREF) {
    try { REFLECT_APPLY(WEAK_REF_DEREF, value, []); return true; } catch { /* not WeakRef */ }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try { REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]); return true; } catch { /* not FinalizationRegistry */ }
  }
  for (const fn of [
    STRING_VALUE_OF,
    NUMBER_VALUE_OF,
    BOOLEAN_VALUE_OF,
    SYMBOL_VALUE_OF,
    ...(BIGINT_VALUE_OF ? [BIGINT_VALUE_OF] : []),
  ]) {
    try { REFLECT_APPLY(fn, value, []); return true; } catch { /* not boxed primitive */ }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    if (hasBuiltinBrand(value)) return false;
    let proto = OBJ_GET_PROTOTYPE_OF(value);
    let depth = 0;
    while (proto !== null && proto !== Object.prototype) {
      if (++depth > 16) return false;
      if (REFLECT_APPLY(HAS_OWN, proto, [Symbol.toStringTag])) return false;
      if (hasBuiltinBrand(proto)) return false;
      proto = OBJ_GET_PROTOTYPE_OF(proto);
    }
    return true;
  } catch {
    return false;
  }
}

function isDetachedArrayBuffer(buffer: ArrayBuffer): boolean {
  if (!ARRAY_BUFFER_BYTE_LENGTH) return false;
  try {
    const byteLength = REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, buffer, []);
    if (byteLength === 0) {
      const detachedProp = (buffer as { detached?: unknown }).detached;
      if (detachedProp === true) return true;
      try {
        new Uint8Array(buffer);
      } catch {
        return true;
      }
    }
    return false;
  } catch {
    return true;
  }
}

function snapshotImageBytes(raw: unknown): Uint8Array | null {
  if (!raw || typeof raw !== 'object') return null;
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      const byteLength = REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, raw, []);
      if (typeof byteLength === 'number') {
        if (isDetachedArrayBuffer(raw as ArrayBuffer)) return null;
        return new Uint8Array(new Uint8Array(raw as ArrayBuffer));
      }
    } catch {
      // not ArrayBuffer
    }
  }
  if (
    TYPED_ARRAY_TO_STRING_TAG &&
    TYPED_ARRAY_BUFFER &&
    TYPED_ARRAY_BYTE_OFFSET &&
    TYPED_ARRAY_BYTE_LENGTH
  ) {
    try {
      const tag = REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, raw, []);
      if (tag !== 'Uint8Array') return null;
      const buffer = REFLECT_APPLY(TYPED_ARRAY_BUFFER, raw, []) as ArrayBufferLike;
      const byteOffset = REFLECT_APPLY(TYPED_ARRAY_BYTE_OFFSET, raw, []);
      const byteLength = REFLECT_APPLY(TYPED_ARRAY_BYTE_LENGTH, raw, []);
      if (
        typeof byteOffset !== 'number' ||
        typeof byteLength !== 'number' ||
        byteOffset < 0 ||
        byteLength < 0
      ) {
        return null;
      }
      if (ARRAY_BUFFER_BYTE_LENGTH) {
        try {
          const backingLen = REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, buffer, []);
          if (
            isDetachedArrayBuffer(buffer as ArrayBuffer) ||
            byteOffset + byteLength > backingLen
          ) {
            return null;
          }
        } catch {
          // SharedArrayBuffer fallback
          if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
            const sharedLen = REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, buffer, []);
            if (byteOffset + byteLength > sharedLen) return null;
          } else {
            return null;
          }
        }
      }
      return new Uint8Array(new Uint8Array(buffer, byteOffset, byteLength));
    } catch {
      return null;
    }
  }
  return null;
}

function snapshotQueryEmbedding(raw: unknown): Float32Array | undefined | null {
  if (raw === undefined) return undefined;
  if (!raw || typeof raw !== 'object') return null;
  if (
    !TYPED_ARRAY_TO_STRING_TAG ||
    !TYPED_ARRAY_BUFFER ||
    !TYPED_ARRAY_BYTE_OFFSET ||
    !TYPED_ARRAY_BYTE_LENGTH
  ) {
    return null;
  }
  try {
    const tag = REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, raw, []);
    if (tag !== 'Float32Array') return null;
    const buffer = REFLECT_APPLY(TYPED_ARRAY_BUFFER, raw, []) as ArrayBufferLike;
    const byteOffset = REFLECT_APPLY(TYPED_ARRAY_BYTE_OFFSET, raw, []);
    const byteLength = REFLECT_APPLY(TYPED_ARRAY_BYTE_LENGTH, raw, []);
    if (
      typeof byteOffset !== 'number' ||
      typeof byteLength !== 'number' ||
      byteOffset < 0 ||
      byteLength < 0 ||
      byteLength % 4 !== 0
    ) {
      return null;
    }
    if (ARRAY_BUFFER_BYTE_LENGTH) {
      try {
        const backingLen = REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, buffer, []);
        if (
          isDetachedArrayBuffer(buffer as ArrayBuffer) ||
          byteOffset + byteLength > backingLen
        ) {
          return null;
        }
      } catch {
        if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
          const sharedLen = REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, buffer, []);
          if (byteOffset + byteLength > sharedLen) return null;
        } else {
          return null;
        }
      }
    }
    const copy = new Float32Array(new Float32Array(buffer, byteOffset, byteLength / 4));
    for (let i = 0; i < copy.length; i++) {
      if (!Number.isFinite(copy[i])) return null;
    }
    return copy;
  } catch {
    return null;
  }
}

type TraceRound = CortexTraceV1['rounds'][number];

/**
 * A V4 round that does not replay is asked again in the order of core 6.2.8.
 * One core wrote the whole trace, so the rounds before it have to replay in
 * that order too.
 */
function createRoundReplay(
  session: CortexSession,
  policy: CortexTraceV1['policy'],
  retriever: CortexSession['retriever'],
  queryEmbedding: Float32Array | undefined
): (round: TraceRound) => Promise<CortexRetrieval> {
  const { pack } = session.mounted;
  const rounds: TraceRound[] = [];
  let asCore628 = false;
  return async (round) => {
    rounds.push(round);
    if (!asCore628 || !pack) {
      const retrieved = await retrieveHits(session.mounted, policy, round.query, retriever, queryEmbedding);
      if (retriever || !pack || roundReplays(retrieved, round)) return retrieved;
      asCore628 = rounds.every((item) =>
        roundReplays(retrieveV4AsCore628(pack, policy, item.query, queryEmbedding), item)
      );
      if (!asCore628) return retrieved;
    }
    return retrieveV4AsCore628(pack, policy, round.query, queryEmbedding);
  };
}

function roundReplays(retrieved: CortexRetrieval, round: TraceRound): boolean {
  const ids = retrieved.hits.map((hit) => hit.id);
  return sameStringList(ids, round.lexicalHitIds) && sameReceipt(retrieved, round.queryReceipt);
}

function sameStringList(left: readonly string[], right: readonly string[]): boolean {
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i++) {
    if (left[i] !== right[i]) return false;
  }
  return true;
}
