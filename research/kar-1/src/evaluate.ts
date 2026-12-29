import { types } from 'node:util';
import { anchorRoot, resolveAnchor, type AnchorCommitment } from './anchor.js';
import { digest } from './canonicalize.js';
import {
  closeFrontiers,
  frontierRoot,
  frontierWitnessRoot,
} from './closure.js';
import { decisionRoot, evidenceSetRoot, selectCover } from './cover.js';
import {
  prepareGraph,
  prepareImage,
  semanticRootOf,
  unresolvedEvidence,
} from './graph.js';
import { validatePlan } from './plan.js';
import {
  KAR_VERSION,
  emptyFrontiers,
  zeroCoverage,
  type Decision,
  type EvidenceChoice,
  type KarResult,
  type Status,
  type Witness,
} from './types.js';

const EMPTY_ANCHOR: AnchorCommitment = {
  mode: null,
  procedure: null,
  witness: null,
  nodes: [],
};

const MAX_DIGEST_DEPTH = 128;
const MAX_DIGEST_ARRAY_LEN = 1_000_000;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_KEYS = Object.keys;
const OBJ_DEFINE_PROPERTY = Object.defineProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const URL_HREF =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const URL_SEARCH_PARAMS_HAS =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;
const SENTINEL_OBJ: object = {};

function hasBuiltinBrand(value: object): boolean {
  try {
    if (ARRAY_IS_ARRAY(value)) return true;
    if (ArrayBuffer.isView(value)) return true;
    if (
      types.isNativeError(value) ||
      types.isDate(value) ||
      types.isMap(value) ||
      types.isSet(value) ||
      types.isRegExp(value) ||
      types.isPromise(value) ||
      types.isWeakMap(value) ||
      types.isWeakSet(value) ||
      types.isBoxedPrimitive(value) ||
      types.isArrayBuffer(value) ||
      types.isSharedArrayBuffer(value) ||
      types.isDataView(value) ||
      types.isTypedArray(value) ||
      types.isArgumentsObject(value) ||
      types.isGeneratorObject(value) ||
      types.isMapIterator(value) ||
      types.isSetIterator(value) ||
      types.isModuleNamespaceObject(value)
    ) {
      return true;
    }
    if (value instanceof Error) return true;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {}
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [SENTINEL_OBJ]);
      return true;
    } catch {}
  }
  if (URL_HREF) {
    try {
      REFLECT_APPLY(URL_HREF, value, []);
      return true;
    } catch {}
  }
  if (URL_SEARCH_PARAMS_HAS) {
    try {
      REFLECT_APPLY(URL_SEARCH_PARAMS_HAS, value, ['k']);
      return true;
    } catch {}
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

function snapshotCanonicalizable(
  value: unknown,
  seen: Set<object>,
  depth: number
): unknown {
  if (depth > MAX_DIGEST_DEPTH) {
    throw new Error('uncanonicalizable depth');
  }
  if (value === null || value === undefined) return null;
  const kind = typeof value;
  if (kind === 'boolean' || kind === 'string') return value;
  if (kind === 'number') {
    if (!Number.isFinite(value) || Object.is(value, -0)) {
      throw new Error('uncanonicalizable number');
    }
    return value;
  }
  if (kind !== 'object') {
    throw new Error('uncanonicalizable primitive');
  }
  const obj = value as object;
  if (seen.has(obj)) {
    throw new Error('uncanonicalizable cycle');
  }
  seen.add(obj);
  try {
    let isArr: boolean;
    try {
      isArr = ARRAY_IS_ARRAY(obj);
    } catch {
      throw new Error('uncanonicalizable proxy');
    }
    if (isArr) {
      const arr = obj as unknown[];
      let len: unknown;
      try {
        len = arr.length;
      } catch {
        throw new Error('uncanonicalizable array length');
      }
      if (
        typeof len !== 'number' ||
        !Number.isSafeInteger(len) ||
        len < 0 ||
        Object.is(len, -0)
      ) {
        throw new Error('uncanonicalizable array length');
      }
      if (len > 0) {
        let hasZero: boolean;
        try {
          hasZero = REFLECT_APPLY(HAS_OWN, arr, [0]);
        } catch {
          throw new Error('uncanonicalizable array trap');
        }
        if (!hasZero) {
          throw new Error('uncanonicalizable sparse array');
        }
      }
      if (len > MAX_DIGEST_ARRAY_LEN) {
        throw new Error('uncanonicalizable oversized array');
      }
      const out: unknown[] = [];
      for (let i = 0; i < len; i += 1) {
        let hasIdx: boolean;
        try {
          hasIdx = REFLECT_APPLY(HAS_OWN, arr, [i]);
        } catch {
          throw new Error('uncanonicalizable array trap');
        }
        if (!hasIdx) {
          throw new Error('uncanonicalizable sparse array');
        }
        let item: unknown;
        try {
          item = arr[i];
        } catch {
          throw new Error('uncanonicalizable array getter');
        }
        out.push(snapshotCanonicalizable(item, seen, depth + 1));
      }
      let endLen: unknown;
      try {
        endLen = arr.length;
      } catch {
        throw new Error('uncanonicalizable array length');
      }
      if (!Object.is(endLen, len)) {
        throw new Error('uncanonicalizable mutating array');
      }
      return out;
    }
    if (!isPlainRecord(obj)) {
      throw new Error('uncanonicalizable exotic object');
    }
    let keys: string[];
    try {
      keys = OBJ_KEYS(obj);
    } catch {
      throw new Error('uncanonicalizable object keys');
    }
    const out: Record<string, unknown> = {};
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      let hasKey: boolean;
      try {
        hasKey = REFLECT_APPLY(HAS_OWN, obj, [key]);
      } catch {
        throw new Error('uncanonicalizable object trap');
      }
      if (!hasKey) {
        throw new Error('uncanonicalizable mutated key');
      }
      let prop: unknown;
      try {
        prop = obj[key];
      } catch {
        throw new Error('uncanonicalizable object getter');
      }
      const snapped = snapshotCanonicalizable(prop, seen, depth + 1);
      OBJ_DEFINE_PROPERTY(out, key, {
        value: snapped,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return out;
  } finally {
    seen.delete(obj);
  }
}

type SnapshotResult = { ok: true; value: unknown } | { ok: false };

function trySnapshot(value: unknown): SnapshotResult {
  try {
    return {
      ok: true,
      value: snapshotCanonicalizable(value, new Set<object>(), 0),
    };
  } catch {
    return { ok: false };
  }
}

function safeDigest(value: unknown, fallbackTag: string): string {
  const snap = trySnapshot(value);
  if (!snap.ok) {
    return digest({ uncanonicalizable: fallbackTag });
  }
  try {
    return digest(snap.value);
  } catch {
    return digest({ uncanonicalizable: fallbackTag });
  }
}

export function evaluate(
  imageInput: unknown,
  graphInput: unknown,
  query: unknown,
  planInput: unknown
): KarResult {
  const queryRoot = safeDigest(
    typeof query === 'string' ? query : null,
    'query'
  );

  const imageSnap = trySnapshot(imageInput);
  let preparedImage: ReturnType<typeof prepareImage> = null;
  if (imageSnap.ok && isPlainRecord(imageSnap.value)) {
    try {
      preparedImage = prepareImage(imageSnap.value);
    } catch {
      preparedImage = null;
    }
  }
  const knowledgeRoot = preparedImage
    ? preparedImage.knowledgeRoot
    : imageSnap.ok
      ? digest({ invalidImage: true, image: imageSnap.value ?? null })
      : digest({ uncanonicalizable: 'image' });

  const graphSnap = trySnapshot(graphInput);
  let graph: ReturnType<typeof prepareGraph> = null;
  if (graphSnap.ok && isPlainRecord(graphSnap.value)) {
    try {
      graph = prepareGraph(graphSnap.value);
    } catch {
      graph = null;
    }
  }
  let semanticRoot: string;
  if (graph) {
    try {
      semanticRoot = semanticRootOf(graph);
    } catch {
      graph = null;
      semanticRoot = graphSnap.ok
        ? digest({ invalid: true, graph: graphSnap.value ?? null })
        : digest({ uncanonicalizable: 'graph' });
    }
  } else {
    semanticRoot = graphSnap.ok
      ? digest({ invalid: true, graph: graphSnap.value ?? null })
      : digest({ uncanonicalizable: 'graph' });
  }

  const planSnap = trySnapshot(planInput);
  let plan: ReturnType<typeof validatePlan> = null;
  if (planSnap.ok && isPlainRecord(planSnap.value)) {
    try {
      plan = validatePlan(planSnap.value);
    } catch {
      plan = null;
    }
  }
  const planRoot = plan
    ? digest(plan)
    : planSnap.ok
      ? digest(planSnap.value ?? null)
      : digest({ uncanonicalizable: 'plan' });

  const emit = (
    status: Status,
    evidenceIds: string[] = [],
    frontiers = emptyFrontiers(),
    witnesses: Witness[] = [],
    choices: EvidenceChoice[] = [],
    decision?: Decision,
    commitment: AnchorCommitment = EMPTY_ANCHOR
  ): KarResult => {
    const baseDecision: Decision = decision ?? {
      status,
      profile: plan?.profile ?? '',
      cardinality: 0,
      coverage: plan ? requiredCoverage(plan) : zeroCoverage(),
    };
    const decided: Decision =
      baseDecision.status === status
        ? baseDecision
        : { ...baseDecision, status };
    const anchor = anchorRoot(commitment);
    const frontier = frontierRoot(frontiers);
    const witness = frontierWitnessRoot(witnesses);
    const evidence = evidenceSetRoot(choices);
    const decisionHash = decisionRoot(decided);
    const roots = {
      knowledgeRoot,
      semanticRoot,
      queryRoot,
      planRoot,
      anchorRoot: anchor,
      frontierRoot: frontier,
      frontierWitnessRoot: witness,
      evidenceSetRoot: evidence,
      decisionRoot: decisionHash,
      karRoot: digest({
        knowledgeRoot,
        semanticRoot,
        queryRoot,
        planRoot,
        anchorRoot: anchor,
        frontierRoot: frontier,
        evidenceSetRoot: evidence,
        decisionRoot: decisionHash,
      }),
    };
    return {
      version: KAR_VERSION,
      status,
      evidenceIds,
      choices,
      frontiers,
      witnesses,
      decision: decided,
      roots,
    };
  };

  if (!plan || typeof query !== 'string') return emit('PLAN_INVALID');
  if (!preparedImage || !graph) return emit('GRAPH_INVALID');
  if (
    graph.knowledgeRoot !== preparedImage.knowledgeRoot ||
    unresolvedEvidence(graph, preparedImage.texts)
  ) {
    return emit('GRAPH_NOT_BOUND');
  }
  if (plan.lexical) {
    for (const evidenceId of plan.lexical.evidenceIds) {
      if (!preparedImage.texts.has(evidenceId)) return emit('GRAPH_NOT_BOUND');
    }
  }

  const nodeIds = new Set(graph.nodes.map((node) => node.id));
  const resolved = resolveAnchor(query, nodeIds, plan.anchor);
  if (
    plan.anchor.mode === 'recompute' &&
    plan.anchor.procedure !== 'member-id-v1'
  ) {
    return emit(
      'PLAN_INVALID',
      [],
      emptyFrontiers(),
      [],
      [],
      undefined,
      resolved.commitment
    );
  }
  if (resolved.rejected) {
    return emit(
      'ANCHOR_REJECTED',
      [],
      emptyFrontiers(),
      [],
      [],
      undefined,
      resolved.commitment
    );
  }

  const closed = closeFrontiers(graph, plan, resolved.commitment.nodes);
  if (!closed.ok) {
    return emit(
      'CLOSURE_BOUND_EXCEEDED',
      [],
      emptyFrontiers(),
      [],
      [],
      undefined,
      resolved.commitment
    );
  }

  const cover = selectCover(plan, closed.admissions, preparedImage.texts);
  return emit(
    cover.status,
    cover.evidenceIds,
    closed.frontiers,
    closed.witnesses,
    cover.choices,
    cover.decision,
    resolved.commitment
  );
}

function requiredCoverage(plan: NonNullable<ReturnType<typeof validatePlan>>) {
  const coverage = zeroCoverage();
  for (const frontier of OBJ_KEYS(coverage) as (keyof typeof coverage)[]) {
    coverage[frontier] = {
      covered: 0,
      required:
        plan.coverageMode === 'requirements'
          ? plan.requirements[frontier].length
          : 1,
    };
  }
  return coverage;
}
