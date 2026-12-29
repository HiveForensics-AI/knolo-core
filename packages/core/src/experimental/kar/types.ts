/**
 * Experimental KAR types.
 * Certificate fields use frozen semantics `kar-1-research-1`.
 * This module is not a stable `@knolo/core` root export.
 */

export const KAR_VERSION = 'kar-1-research-1' as const;

/** Marks this entrypoint as experimental. It is not part of the certificate. */
export const KAR_API = 'experimental' as const;

export const FRONTIERS = Object.freeze(['F_S', 'F_O', 'F_Q', 'F_T', 'F_A'] as const);
export type Frontier = (typeof FRONTIERS)[number];

export const PROFILES = Object.freeze(['minimum-cover', 'minimum-cover-redundancy-v1', 'exp1-lexicographic'] as const);
export type Profile = (typeof PROFILES)[number];

export type Status =
  | 'SATISFIED'
  | 'UNSATISFIED_EVIDENCE_REQUIREMENTS'
  | 'SEARCH_BOUND_EXCEEDED'
  | 'CLOSURE_BOUND_EXCEEDED'
  | 'ANCHOR_REJECTED'
  | 'GRAPH_NOT_BOUND'
  | 'GRAPH_INVALID'
  | 'PLAN_INVALID';

export type EvidenceRecord = { id: string; text: string };

/** Research projection of evidence. This is the preimage of KnowledgeRoot. */
export type Image = {
  version: 1;
  evidence: EvidenceRecord[];
};

export type Node = { id: string };

export type Relation = {
  id: string;
  from: string;
  relation: string;
  to: string;
};

export type EvidenceBinding = {
  id: string;
  nodeId: string;
  evidenceId: string;
  requirements: string[];
  authority?: number;
  unauthorized?: boolean;
  validFrom?: string;
  validUntil?: string;
  provenance?: string;
};

/** Committed Evidence Graph (CEG). Symbol G in the frozen specification. */
export type CommittedEvidenceGraph = {
  version: 1;
  knowledgeRoot: string;
  provenance: { producer: string; note?: string };
  nodes: Node[];
  relations: Relation[];
  bindings: EvidenceBinding[];
};

export type Graph = CommittedEvidenceGraph;

export type WitnessRecord = { nodeId: string; queryTerm?: string };

export type AnchorSpec =
  | { mode: 'recompute'; procedure: string }
  | { mode: 'supplied'; witness: WitnessRecord[] };

export type Bounds = {
  maxAnchorNodes: number;
  maxClosureNodes: number;
  maxClosureEdges: number;
  maxFrontierEvidence: number;
  maxRequirementsPerFrontier: number;
  maxEvidenceBindings: number;
  maxCoverVisits: number;
};

export type Plan = {
  version: 1;
  anchor: AnchorSpec;
  frontierMap: Record<string, Frontier>;
  depth: number;
  cardinalityBound: number;
  coverageMode: 'requirements' | 'nonempty';
  requirements: Record<Frontier, string[]>;
  floors: Record<Frontier, string>;
  profile: Profile;
  asOf: string;
  minAuthority: number | null;
  bounds: Bounds;
  lexical: null | { frontier: Frontier; evidenceIds: string[] };
};

export type PathStep = { node: string; relation?: string };

export type Witness = {
  evidenceId: string;
  frontier: Frontier;
  anchorId: string | null;
  path: PathStep[];
};

export type CoveragePair = { covered: number; required: number };

export type Rational = { numerator: number; denominator: number };

export type Decision = {
  status: Status;
  profile: string;
  cardinality: number;
  coverage: Record<Frontier, CoveragePair>;
  redundancy?: Rational;
};

export type EvidenceChoice = { evidenceId: string; frontiers: Frontier[] };

export type Roots = {
  knowledgeRoot: string;
  semanticRoot: string;
  queryRoot: string;
  planRoot: string;
  anchorRoot: string;
  frontierRoot: string;
  frontierWitnessRoot: string;
  evidenceSetRoot: string;
  decisionRoot: string;
  karRoot: string;
};

/** Frozen research certificate. Do not add fields. */
export type KarResult = {
  version: typeof KAR_VERSION;
  status: Status;
  evidenceIds: string[];
  choices: EvidenceChoice[];
  frontiers: Record<Frontier, string[]>;
  witnesses: Witness[];
  decision: Decision;
  roots: Roots;
};

export type KarIssue = {
  code: string;
  path: string;
  message: string;
};

const MAX_KAR_ERROR_ISSUES = 1024;
const MAX_KAR_ERROR_KEY_SCAN = 4096;
const MAX_ARRAY_INDEX = 0xfffffffe;
const HAS_OWN = Object.prototype.hasOwnProperty;
const ARRAY_SORT = Array.prototype.sort;

function hasLoneSurrogate(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const unit = value.charCodeAt(i);
    if (unit >= 0xd800 && unit <= 0xdbff) {
      if (i + 1 >= value.length) return true;
      const next = value.charCodeAt(i + 1);
      if (next < 0xdc00 || next > 0xdfff) return true;
      i += 1;
    } else if (unit >= 0xdc00 && unit <= 0xdfff) {
      return true;
    }
  }
  return false;
}

function isValidKarErrorText(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    !value.includes('\0') &&
    !hasLoneSurrogate(value)
  );
}

function defineOwnKarProp(target: object, key: PropertyKey, value: unknown): void {
  const desc = Object.create(null) as PropertyDescriptor;
  desc.value = value;
  desc.writable = true;
  desc.enumerable = true;
  desc.configurable = true;
  Object.defineProperty(target, key, desc);
}

function readOwnStringField(rec: Record<string, unknown>, key: string): string {
  try {
    if (!HAS_OWN.call(rec, key)) return '';
    const val = rec[key];
    if (typeof val !== 'string' || val.includes('\0') || hasLoneSurrogate(val)) {
      return '';
    }
    return val;
  } catch {
    return '';
  }
}

function parseCanonicalArrayIndex(key: string, maxExclusive: number): number {
  if (key.length === 0 || key.length > 10) return -1;
  if (key.length > 1 && key.charCodeAt(0) === 48) return -1;
  for (let i = 0; i < key.length; i += 1) {
    const code = key.charCodeAt(i);
    if (code < 48 || code > 57) return -1;
  }
  const index = Number(key);
  if (
    !Number.isSafeInteger(index) ||
    index < 0 ||
    index > MAX_ARRAY_INDEX ||
    index >= maxExclusive
  ) {
    return -1;
  }
  return index;
}

function cloneKarIssue(errors: readonly unknown[], index: number): KarIssue | null {
  let issue: unknown;
  try {
    if (!HAS_OWN.call(errors, index)) return null;
    issue = errors[index];
    if (!issue || typeof issue !== 'object' || Array.isArray(issue)) return null;
  } catch {
    return null;
  }
  const rec = issue as Record<string, unknown>;
  const entry: KarIssue = {
    code: readOwnStringField(rec, 'code'),
    path: readOwnStringField(rec, 'path'),
    message: readOwnStringField(rec, 'message'),
  };
  return Object.freeze(entry);
}

function cloneKarIssues(errors: unknown): KarIssue[] {
  const cloned: KarIssue[] = [];
  let isArr = false;
  try {
    isArr = Array.isArray(errors);
  } catch {
    isArr = false;
  }
  if (!isArr) {
    return Object.freeze(cloned) as unknown as KarIssue[];
  }
  const arr = errors as readonly unknown[];
  let len = 0;
  try {
    const rawLen = arr.length;
    if (
      typeof rawLen === 'number' &&
      Number.isSafeInteger(rawLen) &&
      rawLen > 0 &&
      !Object.is(rawLen, -0)
    ) {
      len = rawLen;
    }
  } catch {
    len = 0;
  }
  if (len === 0) {
    return Object.freeze(cloned) as unknown as KarIssue[];
  }

  let outIndex = 0;
  if (len <= MAX_KAR_ERROR_ISSUES) {
    for (let i = 0; i < len && outIndex < MAX_KAR_ERROR_ISSUES; i += 1) {
      const entry = cloneKarIssue(arr, i);
      if (entry !== null) {
        defineOwnKarProp(cloned, outIndex, entry);
        outIndex += 1;
      }
    }
  } else {
    let rawKeys: string[];
    try {
      rawKeys = Object.keys(arr);
    } catch {
      rawKeys = [];
    }
    const indices: number[] = [];
    let indexCount = 0;
    const scanLimit =
      rawKeys.length < MAX_KAR_ERROR_KEY_SCAN
        ? rawKeys.length
        : MAX_KAR_ERROR_KEY_SCAN;
    for (let i = 0; i < scanLimit; i += 1) {
      const parsed = parseCanonicalArrayIndex(rawKeys[i], len);
      if (parsed >= 0) {
        defineOwnKarProp(indices, indexCount, parsed);
        indexCount += 1;
      }
    }
    ARRAY_SORT.call(indices, (a, b) => a - b);
    for (let i = 0; i < indices.length && outIndex < MAX_KAR_ERROR_ISSUES; i += 1) {
      const entry = cloneKarIssue(arr, indices[i]);
      if (entry !== null) {
        defineOwnKarProp(cloned, outIndex, entry);
        outIndex += 1;
      }
    }
  }
  return Object.freeze(cloned) as unknown as KarIssue[];
}

export class KarError extends Error {
  declare readonly code: string;
  declare readonly errors: KarIssue[];

  constructor(code: string, message: string, errors: KarIssue[] = []) {
    if (!isValidKarErrorText(code)) {
      throw new TypeError(
        'KarError code must be a non-empty valid UTF-16 string without NUL bytes.'
      );
    }
    if (!isValidKarErrorText(message)) {
      throw new TypeError(
        'KarError message must be a non-empty valid UTF-16 string without NUL bytes.'
      );
    }
    super(message);
    defineOwnKarProp(this, 'name', 'KarError');
    defineOwnKarProp(this, 'code', code);
    defineOwnKarProp(this, 'errors', cloneKarIssues(errors));
  }
}
/**
 * Execution indexes. They are not hashed and they are not accepted by verifyKar.
 * Relation lists are sorted by relation id. Binding lists keep prepared-graph order.
 */
export type KarIndexes = {
  evidenceById: ReadonlyMap<string, EvidenceRecord>;
  nodeById: ReadonlyMap<string, Node>;
  relationsByFrom: ReadonlyMap<string, readonly Relation[]>;
  bindingsByNode: ReadonlyMap<string, readonly EvidenceBinding[]>;
  bindingsByEvidence: ReadonlyMap<string, readonly EvidenceBinding[]>;
};

export type KarImageIdentity = {
  /** V5 mounted state identity. Null for a research-projection session. */
  stateRoot: string | null;
  /** Frozen KAR research projection root. Not a V5 state root. */
  knowledgeRoot: string;
  objectRoot: string | null;
  commitDigest: string | null;
};

export type KarSelectedEvidence = {
  id: string;
  source?: string;
  text?: string;
  metadata?: Record<string, unknown>;
  frontiers: Frontier[];
};

/**
 * Developer result. `certificate` is the frozen KarResult.
 * Display fields sit outside that certificate.
 */
export type KarEvaluation = {
  experimental: true;
  api: typeof KAR_API;
  version: typeof KAR_VERSION;
  status: Status;
  code: string | null;
  proposition: string;
  plan: Plan | null;
  image: KarImageIdentity;
  frontiers: Record<Frontier, string[]>;
  selectedEvidence: KarSelectedEvidence[];
  witnesses: Witness[];
  certificate: KarResult;
};

export type KarSidecarV1 = {
  version: 1;
  stateRoot: string;
  objectRoot: string;
  commitDigest: string;
  knowledgeRoot: string;
  graph: CommittedEvidenceGraph;
};

export function emptyFrontiers(): Record<Frontier, string[]> {
  return { F_S: [], F_O: [], F_Q: [], F_T: [], F_A: [] };
}

export function zeroCoverage(): Record<Frontier, CoveragePair> {
  return {
    F_S: { covered: 0, required: 0 },
    F_O: { covered: 0, required: 0 },
    F_Q: { covered: 0, required: 0 },
    F_T: { covered: 0, required: 0 },
    F_A: { covered: 0, required: 0 },
  };
}

export function karStatusCode(status: Status): string | null {
  switch (status) {
    case 'GRAPH_INVALID':
      return 'KAR_GRAPH_INVALID';
    case 'GRAPH_NOT_BOUND':
      return 'KAR_GRAPH_NOT_BOUND';
    case 'PLAN_INVALID':
      return 'KAR_PLAN_INVALID';
    case 'ANCHOR_REJECTED':
      return 'KAR_ANCHOR_REJECTED';
    case 'CLOSURE_BOUND_EXCEEDED':
      return 'KAR_CLOSURE_BOUND_EXCEEDED';
    case 'SEARCH_BOUND_EXCEEDED':
      return 'KAR_SEARCH_BOUND_EXCEEDED';
    default:
      return null;
  }
}
