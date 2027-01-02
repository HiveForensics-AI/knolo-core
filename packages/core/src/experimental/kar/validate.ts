import { prepareGraph } from './graph.js';
import { validatePlan } from './plan.js';
import {
  FRONTIERS,
  KAR_VERSION,
  type Decision,
  type EvidenceChoice,
  type Frontier,
  type KarIssue,
  type KarResult,
  type KarSidecarV1,
  type PathStep,
  type Plan,
  type Roots,
  type Status,
  type Witness,
} from './types.js';

const ROOT = /^sha256-[0-9a-f]{64}$/;
const STATUSES: readonly Status[] = [
  'SATISFIED',
  'UNSATISFIED_EVIDENCE_REQUIREMENTS',
  'SEARCH_BOUND_EXCEEDED',
  'CLOSURE_BOUND_EXCEEDED',
  'ANCHOR_REJECTED',
  'GRAPH_NOT_BOUND',
  'GRAPH_INVALID',
  'PLAN_INVALID',
];

const ROOT_NAMES = [
  'knowledgeRoot',
  'semanticRoot',
  'queryRoot',
  'planRoot',
  'anchorRoot',
  'frontierRoot',
  'frontierWitnessRoot',
  'evidenceSetRoot',
  'decisionRoot',
  'karRoot',
] as const satisfies readonly (keyof Roots)[];
const CERTIFICATE_FIELDS: readonly (keyof KarResult)[] = [
  'version',
  'status',
  'evidenceIds',
  'choices',
  'frontiers',
  'witnesses',
  'decision',
  'roots',
];
const DECISION_FIELDS: readonly (keyof Decision)[] = [
  'status',
  'profile',
  'cardinality',
  'coverage',
  'redundancy',
];

export type Validation<T> =
  { ok: true; value: T } | { ok: false; errors: KarIssue[] };

const TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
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
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const FINALIZATION_REGISTRY_PROBE: object = {};
const ERROR_IS_ERROR = (Error as { isError?: (value: unknown) => boolean })
  .isError;
const NOOP = () => {};

function hasExoticBrand(value: object): boolean {
  if (ArrayBuffer.isView(value)) return true;
  if (typeof ERROR_IS_ERROR === 'function') {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  try {
    DATE_VALUE_OF.call(value);
    return true;
  } catch {
    // not a Date
  }
  if (REGEXP_SOURCE) {
    try {
      REGEXP_SOURCE.call(value);
      return true;
    } catch {
      // not a RegExp
    }
  }
  if (MAP_SIZE) {
    try {
      MAP_SIZE.call(value);
      return true;
    } catch {
      // not a Map
    }
  }
  if (SET_SIZE) {
    try {
      SET_SIZE.call(value);
      return true;
    } catch {
      // not a Set
    }
  }
  try {
    WEAK_MAP_HAS.call(value as WeakMap<object, unknown>, value);
    return true;
  } catch {
    // not a WeakMap
  }
  try {
    WEAK_SET_HAS.call(value as WeakSet<object>, value);
    return true;
  } catch {
    // not a WeakSet
  }
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return true;
  } catch {
    // not a Promise
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {
      // not an ArrayBuffer
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {
      // not a SharedArrayBuffer
    }
  }
  try {
    BOOLEAN_VALUE_OF.call(value);
    return true;
  } catch {
    // not a boxed Boolean
  }
  try {
    NUMBER_VALUE_OF.call(value);
    return true;
  } catch {
    // not a boxed Number
  }
  try {
    STRING_VALUE_OF.call(value);
    return true;
  } catch {
    // not a boxed String
  }
  try {
    SYMBOL_VALUE_OF.call(value);
    return true;
  } catch {
    // not a boxed Symbol
  }
  if (BIGINT_VALUE_OF) {
    try {
      BIGINT_VALUE_OF.call(value);
      return true;
    } catch {
      // not a boxed BigInt
    }
  }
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
      FINALIZATION_REGISTRY_UNREGISTER.call(value, FINALIZATION_REGISTRY_PROBE);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  try {
    if (HAS_OWN.call(value, Symbol.toStringTag)) return true;
    let cursor: unknown = Object.getPrototypeOf(value);
    while (cursor && typeof cursor === 'object') {
      if (HAS_OWN.call(cursor, Symbol.toStringTag)) return true;
      cursor = Object.getPrototypeOf(cursor);
    }
    return TO_STRING.call(value) !== '[object Object]';
  } catch {
    return true;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return !hasExoticBrand(value);
}

function ownField(record: Record<string, unknown>, key: string): unknown {
  return HAS_OWN.call(record, key) ? record[key] : undefined;
}

function issue(code: string, path: string, message: string): KarIssue {
  return { code, path, message };
}

function fail(errors: KarIssue[]): Validation<never> {
  return { ok: false, errors };
}

export function validateKarSidecar(input: unknown): Validation<KarSidecarV1> {
  if (!isRecord(input))
    return fail([
      issue('KAR_SIDECAR_INVALID', '', 'A KAR sidecar must be an object.'),
    ]);
  const errors: KarIssue[] = [];
  if (ownField(input, 'version') !== 1) {
    errors.push(
      issue('KAR_SIDECAR_INVALID', 'version', 'Sidecar version must be 1.')
    );
  }
  const snappedRoots: Record<
    'stateRoot' | 'objectRoot' | 'commitDigest' | 'knowledgeRoot',
    string
  > = {
    stateRoot: '',
    objectRoot: '',
    commitDigest: '',
    knowledgeRoot: '',
  };
  for (const field of [
    'stateRoot',
    'objectRoot',
    'commitDigest',
    'knowledgeRoot',
  ] as const) {
    const value = ownField(input, field);
    if (typeof value !== 'string' || !ROOT.test(value)) {
      errors.push(
        issue('KAR_SIDECAR_INVALID', field, `${field} must be a sha256 digest.`)
      );
    } else {
      snappedRoots[field] = value;
    }
  }
  const graph = prepareGraph(ownField(input, 'graph'));
  if (!graph) {
    errors.push(
      issue(
        'KAR_GRAPH_INVALID',
        'graph',
        'The committed evidence graph is not valid.'
      )
    );
    return fail(errors);
  }
  if (errors.length > 0) return fail(errors);
  if (graph.knowledgeRoot !== snappedRoots.knowledgeRoot) {
    return fail([
      issue(
        'KAR_GRAPH_NOT_BOUND',
        'knowledgeRoot',
        'Sidecar knowledgeRoot does not equal the committed evidence graph knowledgeRoot.'
      ),
    ]);
  }
  return {
    ok: true,
    value: {
      version: 1,
      stateRoot: snappedRoots.stateRoot,
      objectRoot: snappedRoots.objectRoot,
      commitDigest: snappedRoots.commitDigest,
      knowledgeRoot: snappedRoots.knowledgeRoot,
      graph,
    },
  };
}

export function validateKarPlan(input: unknown): Validation<Plan> {
  const plan = validatePlan(input);
  if (!plan) {
    return fail([
      issue('KAR_PLAN_INVALID', '', 'The plan is not a valid KAR plan.'),
    ]);
  }
  return { ok: true, value: plan };
}

export function validateKarResult(input: unknown): Validation<KarResult> {
  const certificate = snapshotCertificate(input);
  if (!certificate) {
    return fail([
      issue(
        'KAR_RESULT_INVALID',
        '',
        'The value is not a KAR result or evaluation certificate.'
      ),
    ]);
  }
  return { ok: true, value: certificate };
}

export function certificateOf(input: unknown): KarResult | null {
  return certificateOfRecord(input, new Set());
}

function certificateOfRecord(
  input: unknown,
  seen: Set<object>
): KarResult | null {
  if (!isRecord(input)) return null;
  if (seen.has(input)) return null;
  seen.add(input);
  const nestedCert = ownField(input, 'certificate');
  if (isRecord(nestedCert)) return certificateOfRecord(nestedCert, seen);
  if (ownField(input, 'version') !== KAR_VERSION) return null;
  const status = ownField(input, 'status');
  if (typeof status !== 'string' || !STATUSES.includes(status as Status))
    return null;
  if (!stringArray(ownField(input, 'evidenceIds'))) return null;
  if (
    !Array.isArray(ownField(input, 'choices')) ||
    !Array.isArray(ownField(input, 'witnesses'))
  )
    return null;
  const frontiers = ownField(input, 'frontiers');
  const decision = ownField(input, 'decision');
  const roots = ownField(input, 'roots');
  if (!isRecord(frontiers) || !isRecord(decision) || !isRecord(roots))
    return null;
  for (const frontier of FRONTIERS) {
    if (!stringArray(ownField(frontiers, frontier))) return null;
  }
  if (ownField(decision, 'status') !== status) return null;
  for (const name of ROOT_NAMES) {
    const rootValue = ownField(roots, name);
    if (typeof rootValue !== 'string' || !ROOT.test(rootValue)) return null;
  }
  return input as unknown as KarResult;
}

/**
 * Copies a certificate and checks every part of it against the published
 * `kar-result-v1` schema. Each field is read once. Returns null when a part is
 * missing, unknown or has another shape.
 */
export function snapshotCertificate(input: unknown): KarResult | null {
  try {
    const seen = new Set<object>();
    let record = input;
    for (;;) {
      if (!isRecord(record) || seen.has(record)) return null;
      seen.add(record);
      const nested = ownField(record, 'certificate');
      if (!isRecord(nested)) break;
      record = nested;
    }
    if (!hasOnly(record, CERTIFICATE_FIELDS)) return null;
    if (ownField(record, 'version') !== KAR_VERSION) return null;
    const status = ownField(record, 'status');
    if (!STATUSES.includes(status as Status)) return null;
    const evidenceIds = listOf(ownField(record, 'evidenceIds'), textOf);
    const choices = listOf(ownField(record, 'choices'), choiceOf);
    const frontiers = byFrontier(ownField(record, 'frontiers'), (value) =>
      listOf(value, textOf)
    );
    const witnesses = listOf(ownField(record, 'witnesses'), witnessOf);
    const decision = decisionOf(ownField(record, 'decision'), status as Status);
    const roots = rootsOf(ownField(record, 'roots'));
    if (
      !evidenceIds ||
      !choices ||
      !frontiers ||
      !witnesses ||
      !decision ||
      !roots
    )
      return null;
    return {
      version: KAR_VERSION,
      status: status as Status,
      evidenceIds,
      choices,
      frontiers,
      witnesses,
      decision,
      roots,
    };
  } catch {
    // A revoked Proxy or a throwing getter is not a certificate.
    return null;
  }
}

/** A plain record without fields other than `names`. */
function hasOnly(
  value: unknown,
  names: readonly string[]
): value is Record<string, unknown> {
  return (
    isRecord(value) && Object.keys(value).every((key) => names.includes(key))
  );
}

function choiceOf(value: unknown): EvidenceChoice | null {
  if (!hasOnly(value, ['evidenceId', 'frontiers'])) return null;
  const evidenceId = textOf(ownField(value, 'evidenceId'));
  const frontiers = listOf(ownField(value, 'frontiers'), frontierOf);
  if (evidenceId === null || !frontiers) return null;
  return { evidenceId, frontiers };
}

function witnessOf(value: unknown): Witness | null {
  if (!hasOnly(value, ['evidenceId', 'frontier', 'anchorId', 'path']))
    return null;
  const evidenceId = textOf(ownField(value, 'evidenceId'));
  const frontier = frontierOf(ownField(value, 'frontier'));
  const anchorId = ownField(value, 'anchorId');
  const path = listOf(ownField(value, 'path'), stepOf);
  if (evidenceId === null || !frontier || !path) return null;
  if (anchorId !== null && typeof anchorId !== 'string') return null;
  return { evidenceId, frontier, anchorId, path };
}

function stepOf(value: unknown): PathStep | null {
  if (!hasOnly(value, ['node', 'relation'])) return null;
  const node = textOf(ownField(value, 'node'));
  const relation = ownField(value, 'relation');
  if (node === null) return null;
  if (relation === undefined) return { node };
  return typeof relation === 'string' ? { node, relation } : null;
}

function decisionOf(value: unknown, status: Status): Decision | null {
  if (!hasOnly(value, DECISION_FIELDS)) return null;
  if (ownField(value, 'status') !== status) return null;
  const profile = textOf(ownField(value, 'profile'));
  const cardinality = countOf(ownField(value, 'cardinality'));
  const coverage = byFrontier(ownField(value, 'coverage'), (pair) => {
    if (!hasOnly(pair, ['covered', 'required'])) return null;
    const covered = countOf(ownField(pair, 'covered'));
    const required = countOf(ownField(pair, 'required'));
    return covered === null || required === null ? null : { covered, required };
  });
  if (profile === null || cardinality === null || !coverage) return null;
  const redundancy = ownField(value, 'redundancy');
  if (redundancy === undefined)
    return { status, profile, cardinality, coverage };
  if (!hasOnly(redundancy, ['numerator', 'denominator'])) return null;
  // Core 6.2.7 could round these two to integers above 2^53, so countOf would
  // reject a stored result.
  const numerator = ownField(redundancy, 'numerator');
  const denominator = ownField(redundancy, 'denominator');
  if (
    !Number.isInteger(numerator) ||
    !Number.isInteger(denominator) ||
    Object.is(numerator, -0) ||
    Object.is(denominator, -0)
  )
    return null;
  return {
    status,
    profile,
    cardinality,
    coverage,
    redundancy: {
      numerator: numerator as number,
      denominator: denominator as number,
    },
  };
}

function rootsOf(value: unknown): Roots | null {
  if (!hasOnly(value, ROOT_NAMES)) return null;
  const roots: [string, string][] = [];
  for (const name of ROOT_NAMES) {
    const root = ownField(value, name);
    if (typeof root !== 'string' || !ROOT.test(root)) return null;
    roots.push([name, root]);
  }
  // fromEntries defines own fields, so an inherited setter never runs.
  return Object.fromEntries(roots) as Roots;
}

function byFrontier<T>(
  value: unknown,
  read: (item: unknown) => T | null
): Record<Frontier, T> | null {
  if (!hasOnly(value, FRONTIERS)) return null;
  const items: [Frontier, T][] = [];
  for (const frontier of FRONTIERS) {
    const item = read(ownField(value, frontier));
    if (item === null) return null;
    items.push([frontier, item]);
  }
  return Object.fromEntries(items) as Record<Frontier, T>;
}

function listOf<T>(
  value: unknown,
  read: (item: unknown) => T | null
): T[] | null {
  if (!Array.isArray(value)) return null;
  const length = value.length;
  const items: T[] = [];
  for (let index = 0; index < length; index += 1) {
    if (!HAS_OWN.call(value, index)) return null;
    const item = read(value[index]);
    if (item === null) return null;
    items.push(item);
  }
  return value.length === length ? items : null;
}

function textOf(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function frontierOf(value: unknown): Frontier | null {
  return FRONTIERS.includes(value as Frontier) ? (value as Frontier) : null;
}

function countOf(value: unknown): number | null {
  return Number.isSafeInteger(value) &&
    (value as number) >= 0 &&
    !Object.is(value, -0)
    ? (value as number)
    : null;
}

function stringArray(value: unknown): value is string[] {
  if (!Array.isArray(value)) return false;
  const len = value.length;
  for (let i = 0; i < len; i += 1) {
    if (value.length !== len) return false;
    if (!HAS_OWN.call(value, i)) return false;
    const item = value[i];
    if (value.length !== len) return false;
    if (typeof item !== 'string') return false;
  }
  return value.length === len;
}
