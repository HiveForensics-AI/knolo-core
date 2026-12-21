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
  const rawPlan = Object.prototype.hasOwnProperty.call(input, 'plan')
    ? input.plan
    : undefined;
  if (rawPlan !== undefined) {
    plan = snapshotPlan(rawPlan);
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
  return {
    image,
    policy,
    mounted: { ...mounted, image },
    ...(kar ? { kar } : {}),
    ...(plan !== undefined && planDigest !== undefined
      ? { plan, planDigest }
      : {}),
    model: input.model,
    retriever: input.retriever,
  };
}

function isPlainPlanObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

const MAX_PLAN_DEPTH = 128;

function clonePlanValue(value: unknown, seen: Set<object>, depth = 0): unknown {
  if (depth > MAX_PLAN_DEPTH) {
    throw new CortexError(
      'CORTEX_KAR_UNBOUND',
      'KAR plan exceeds maximum nesting depth.',
      'plan'
    );
  }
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
        out.push(clonePlanValue(value[i], seen, depth + 1));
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
        const cloned = clonePlanValue(value[key], seen, depth + 1);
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
    return clonePlanValue(plan, new Set<object>(), 0) as Record<
      string,
      unknown
    >;
  } catch (error) {
    if (error instanceof CortexError) throw error;
    const message =
      error instanceof Error
        ? error.message
        : 'KAR plan must contain only JSON values.';
    throw new CortexError('CORTEX_KAR_UNBOUND', message, 'plan', error);
  }
}

function parseGraph(graph: unknown): unknown {
  if (typeof graph === 'string') return JSON.parse(graph) as unknown;
  if (graph instanceof Uint8Array)
    return JSON.parse(decodeGraphBytes(graph)) as unknown;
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
