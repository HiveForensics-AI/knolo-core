import { digest } from '../experimental/kar/canonicalize.js';
import { createKarSession, type KarSession } from '../experimental/kar/session.js';
import { KarError } from '../experimental/kar/types.js';
import { CortexError } from './errors.js';
import { resolveCortexPolicy } from './policy.js';
import { mountCortexImage, type CortexMounted, type CortexRetriever } from './retrieve.js';
import type { CortexImageIdentity, CortexMode, CortexPolicyV1 } from './types.js';

export type CortexModelAdapter = {
  planQuestion?: (input: { question: string; mode: CortexMode }) => CortexPlanOutput | Promise<CortexPlanOutput>;
  selectEvidence?: (input: CortexSelectInput) => CortexSelectOutput | Promise<CortexSelectOutput>;
  refineQuery?: (input: CortexRefineInput) => CortexRefineOutput | Promise<CortexRefineOutput>;
  synthesizeAnswer?: (input: CortexSynthesizeInput) => CortexSynthesizeOutput | Promise<CortexSynthesizeOutput>;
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
      kar = createKarSession({ image: mounted.bytes, graph: parseGraph(input.graph) });
    } catch (error) {
      if (error instanceof CortexError) throw error;
      const message = error instanceof KarError || error instanceof Error ? error.message : 'KAR graph is not bound to this image.';
      throw new CortexError('CORTEX_KAR_UNBOUND', message, 'graph', error);
    }
    image.knowledgeRoot = kar.roots.knowledgeRoot;
  }
  const hasPlan = Object.prototype.hasOwnProperty.call(input, 'plan') && input.plan !== undefined;
  const plan = hasPlan ? snapshotPlan(input.plan) : undefined;
  return {
    image,
    policy,
    mounted: { ...mounted, image },
    ...(kar ? { kar } : {}),
    ...(hasPlan ? { plan, planDigest: digest(plan) } : {}),
    model: input.model,
    retriever: input.retriever,
  };
}

const MAX_PLAN_DEPTH = 128;

function snapshotPlan(value: unknown, seen = new Set<object>(), depth = 0): unknown {
  if (depth > MAX_PLAN_DEPTH) {
    throw new CortexError('CORTEX_KAR_UNBOUND', 'KAR plan exceeds maximum nesting depth.', 'plan');
  }
  if (value === null || typeof value === 'boolean' || typeof value === 'string' || typeof value === 'number') {
    return value;
  }
  if (typeof value !== 'object') {
    throw new CortexError('CORTEX_KAR_UNBOUND', 'KAR plan must be JSON-serializable.', 'plan');
  }
  if (seen.has(value)) {
    throw new CortexError('CORTEX_KAR_UNBOUND', 'KAR plan must not contain circular references.', 'plan');
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const out: unknown[] = [];
      for (let index = 0; index < value.length; index += 1) {
        if (!Object.prototype.hasOwnProperty.call(value, String(index))) {
          out.push(null);
          continue;
        }
        const entry = value[index];
        out.push(entry === undefined ? null : snapshotPlan(entry, seen, depth + 1));
      }
      return out;
    }
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>)) {
      const entry = (value as Record<string, unknown>)[key];
      if (entry === undefined) continue;
      Object.defineProperty(out, key, {
        configurable: true,
        enumerable: true,
        value: snapshotPlan(entry, seen, depth + 1),
        writable: true,
      });
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

function parseGraph(graph: unknown): unknown {
  if (typeof graph === 'string') return JSON.parse(graph) as unknown;
  if (graph instanceof Uint8Array) return JSON.parse(decodeGraphBytes(graph)) as unknown;
  return graph;
}

function decodeGraphBytes(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch (error) {
    throw new CortexError('CORTEX_KAR_UNBOUND', 'KAR graph bytes are not valid UTF-8.', 'graph', error);
  }
}
