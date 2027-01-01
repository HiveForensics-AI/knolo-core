import { digest } from '../experimental/kar/canonicalize.js';
import {
  createKarSession,
  type KarSession,
} from '../experimental/kar/session.js';
import { KarError } from '../experimental/kar/types.js';
import { CortexError } from './errors.js';
import { resolveCortexPolicy } from './policy.js';
import {
  mountCortexImage,
  type CortexMounted,
  type CortexRetriever,
} from './retrieve.js';
import type {
  CortexImageIdentity,
  CortexMode,
  CortexPolicyV1,
} from './types.js';

export type CortexModelAdapter = {
  planQuestion?: (input: {
    question: string;
    mode: CortexMode;
  }) => CortexPlanOutput | Promise<CortexPlanOutput>;
  selectEvidence?: (
    input: CortexSelectInput
  ) => CortexSelectOutput | Promise<CortexSelectOutput>;
  refineQuery?: (
    input: CortexRefineInput
  ) => CortexRefineOutput | Promise<CortexRefineOutput>;
  synthesizeAnswer?: (
    input: CortexSynthesizeInput
  ) => CortexSynthesizeOutput | Promise<CortexSynthesizeOutput>;
};

export type CortexPlanOutput = { subquestions: string[] };
export type CortexSelectInput = {
  question: string;
  round: number;
  query: string;
  hits: Array<{ id: string; score: number; excerpt: string; source?: string }>;
};
export type CortexSelectOutput = {
  selectedIds: string[];
  rejected?: Array<{ id: string; reason: string }>;
  reason: string;
};
export type CortexRefineInput = {
  question: string;
  gaps: Array<{ subquestion: string; reason: string }>;
  previousQueries: string[];
};
export type CortexRefineOutput = { query: string; reason: string };
export type CortexSynthesizeInput = {
  question: string;
  mode: CortexMode;
  evidence: Array<{ id: string; excerpt: string; source?: string }>;
};
export type CortexSynthesizeOutput = {
  text: string;
  claims?: Array<{ text: string; evidenceIds: string[] }>;
  citations?: Array<{ evidenceId: string }>;
  gaps?: Array<{ subquestion: string; reason: string }>;
};

export type CortexSession = {
  readonly image: CortexImageIdentity;
  readonly policy: CortexPolicyV1;
  readonly mounted: CortexMounted;
  readonly kar?: KarSession;
  readonly plan?: unknown;
  readonly planDigest?: string;
  readonly model?: CortexModelAdapter;
  readonly retriever?: CortexRetriever;
};

export async function createCortexSession(input: {
  image: Uint8Array | ArrayBuffer;
  graph?: unknown;
  retriever?: CortexRetriever;
  model?: CortexModelAdapter;
  policy?: Partial<CortexPolicyV1>;
  plan?: unknown;
}): Promise<CortexSession> {
  const policy = resolveCortexPolicy(input.policy);
  const mounted = mountCortexImage(input.image);
  const image: CortexImageIdentity = { ...mounted.image };
  let kar: KarSession | undefined;
  if (input.graph !== undefined) {
    try {
      kar = createKarSession({
        image: mounted.bytes,
        graph: parseGraph(input.graph),
      });
    } catch (error) {
      if (error instanceof CortexError) throw error;
      const message =
        error instanceof KarError || error instanceof Error
          ? error.message
          : 'KAR graph is not bound to this image.';
      throw new CortexError('CORTEX_KAR_UNBOUND', message, 'graph', error);
    }
    image.knowledgeRoot = kar.roots.knowledgeRoot;
  }
  let plan: Record<string, unknown> | undefined;
  let planDigest: string | undefined;
  if (input.plan !== undefined) {
    plan = snapshotPlan(input.plan);
    try {
      planDigest = digest(plan);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'KAR plan could not be canonicalized.';
      throw new CortexError('CORTEX_KAR_UNBOUND', message, 'plan', error);
    }
  }
  const model = input.model;
  assertModelHooks(model);
  return {
    image,
    policy,
    mounted: { ...mounted, image },
    ...(kar ? { kar } : {}),
    ...(plan !== undefined && planDigest !== undefined
      ? { plan, planDigest }
      : {}),
    model,
    retriever: input.retriever,
  };
}

const MODEL_HOOKS = [
  'planQuestion',
  'selectEvidence',
  'refineQuery',
  'synthesizeAnswer',
] as const;

/**
 * Every hook is optional, so a misspelled one would go unnoticed: the answer
 * would only say that a model is required. `false` counts as left out, because
 * `enabled && hook` gives it.
 */
function assertModelHooks(model: unknown): void {
  if (!model) return;
  let path = 'model';
  let problem: string | undefined;
  let cause: unknown;
  try {
    let named = isEmptyObject(model);
    if (typeof model === 'object' || typeof model === 'function') {
      for (const name of MODEL_HOOKS) {
        const hook = (model as Record<string, unknown>)[name];
        if (hook !== undefined || name in model) named = true;
        if (hook && typeof hook !== 'function') {
          path = `model.${name}`;
          problem = `${name} must be a function.`;
        }
      }
    }
    if (!named)
      problem = `Model must be an object with at least one of these functions: ${MODEL_HOOKS.join(', ')}.`;
  } catch (error) {
    problem = 'Model could not be read.';
    cause = error;
  }
  if (problem)
    throw new CortexError('CORTEX_POLICY_INVALID', problem, path, cause);
}

function isEmptyObject(value: unknown): boolean {
  return isPlainPlanObject(value) && Object.keys(value).length === 0;
}

function isPlainPlanObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function clonePlanValue(value: unknown, seen: Set<object>): unknown {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new CortexError(
        'CORTEX_KAR_UNBOUND',
        'KAR plan contains a non-finite number.',
        'plan'
      );
    }
    return Object.is(value, -0) ? 0 : value;
  }
  if (Array.isArray(value)) {
    if (seen.has(value)) {
      throw new CortexError(
        'CORTEX_KAR_UNBOUND',
        'KAR plan must not contain circular references.',
        'plan'
      );
    }
    seen.add(value);
    const out: unknown[] = [];
    try {
      for (let i = 0; i < value.length; i += 1) {
        if (!Object.prototype.hasOwnProperty.call(value, i)) {
          throw new CortexError(
            'CORTEX_KAR_UNBOUND',
            'KAR plan arrays must not be sparse.',
            'plan'
          );
        }
        out.push(clonePlanValue(value[i], seen));
      }
    } finally {
      seen.delete(value);
    }
    return out;
  }
  if (isPlainPlanObject(value)) {
    if (seen.has(value)) {
      throw new CortexError(
        'CORTEX_KAR_UNBOUND',
        'KAR plan must not contain circular references.',
        'plan'
      );
    }
    seen.add(value);
    const out: Record<string, unknown> = {};
    try {
      for (const key of Object.keys(value)) {
        const cloned = clonePlanValue(value[key], seen);
        Object.defineProperty(out, key, {
          value: cloned,
          enumerable: true,
          writable: true,
          configurable: true,
        });
      }
    } finally {
      seen.delete(value);
    }
    return out;
  }
  throw new CortexError(
    'CORTEX_KAR_UNBOUND',
    'KAR plan must contain only JSON values.',
    'plan'
  );
}

function snapshotPlan(plan: unknown): Record<string, unknown> {
  try {
    if (!isPlainPlanObject(plan)) {
      throw new CortexError(
        'CORTEX_KAR_UNBOUND',
        'KAR plan must be a JSON object.',
        'plan'
      );
    }
    return clonePlanValue(plan, new Set<object>()) as Record<string, unknown>;
  } catch (error) {
    if (error instanceof CortexError) throw error;
    const message =
      error instanceof Error
        ? error.message
        : 'KAR plan must contain only JSON values.';
    throw new CortexError('CORTEX_KAR_UNBOUND', message, 'plan', error);
  }
}

const arrayBufferByteLengthGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const arrayBufferDetachedGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const arrayBufferSlice = ArrayBuffer.prototype.slice;
const sharedArrayBufferByteLengthGetter =
  typeof SharedArrayBuffer !== 'undefined'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const typedArrayPrototype = Object.getPrototypeOf(Uint8Array.prototype);
const typedArrayTagGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  Symbol.toStringTag
)?.get;
const typedArrayBufferGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'buffer'
)?.get;
const typedArrayByteOffsetGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'byteOffset'
)?.get;
const typedArrayByteLengthGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'byteLength'
)?.get;

function isRealArrayBuffer(value: unknown): value is ArrayBuffer {
  if (!value || typeof value !== 'object' || !arrayBufferByteLengthGetter) {
    return false;
  }
  try {
    arrayBufferByteLengthGetter.call(value);
    return true;
  } catch {
    return false;
  }
}

function isRealSharedArrayBuffer(value: unknown): value is SharedArrayBuffer {
  if (
    !value ||
    typeof value !== 'object' ||
    !sharedArrayBufferByteLengthGetter
  ) {
    return false;
  }
  try {
    sharedArrayBufferByteLengthGetter.call(value);
    return true;
  } catch {
    return false;
  }
}

function isDetachedArrayBuffer(buffer: ArrayBuffer): boolean {
  if (arrayBufferDetachedGetter) {
    return Boolean(arrayBufferDetachedGetter.call(buffer));
  }
  try {
    arrayBufferSlice.call(buffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function copyNonDetachedUint8Array(value: unknown): Uint8Array | null {
  if (!value || typeof value !== 'object' || !ArrayBuffer.isView(value)) {
    return null;
  }
  try {
    if (typedArrayTagGetter?.call(value) !== 'Uint8Array') return null;
    const buffer = typedArrayBufferGetter
      ? (typedArrayBufferGetter.call(value) as ArrayBufferLike)
      : (value as Uint8Array).buffer;
    if (isRealArrayBuffer(buffer)) {
      if (isDetachedArrayBuffer(buffer)) return null;
    } else if (!isRealSharedArrayBuffer(buffer)) {
      return null;
    }
    const byteOffset = typedArrayByteOffsetGetter
      ? Number(typedArrayByteOffsetGetter.call(value))
      : (value as Uint8Array).byteOffset;
    const byteLength = typedArrayByteLengthGetter
      ? Number(typedArrayByteLengthGetter.call(value))
      : (value as Uint8Array).byteLength;
    const copy = new Uint8Array(byteLength);
    copy.set(new Uint8Array(buffer, byteOffset, byteLength));
    return copy;
  } catch {
    return null;
  }
}

function parseGraph(graph: unknown): unknown {
  if (typeof graph === 'string') return JSON.parse(graph) as unknown;
  if (graph && typeof graph === 'object' && ArrayBuffer.isView(graph)) {
    const copied = copyNonDetachedUint8Array(graph);
    if (!copied) {
      throw new CortexError(
        'CORTEX_KAR_UNBOUND',
        'KAR graph bytes must be a non-detached Uint8Array.',
        'graph'
      );
    }
    return JSON.parse(decodeGraphBytes(copied)) as unknown;
  }
  return graph;
}

function decodeGraphBytes(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch (error) {
    throw new CortexError(
      'CORTEX_KAR_UNBOUND',
      'KAR graph bytes are not valid UTF-8.',
      'graph',
      error
    );
  }
}
