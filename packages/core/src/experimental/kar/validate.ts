import { prepareGraph } from './graph.js';
import { validatePlan } from './plan.js';
import {
  FRONTIERS,
  KAR_VERSION,
  type Decision,
  type KarIssue,
  type KarResult,
  type KarSidecarV1,
  type Plan,
  type Status,
} from './types.js';

const ROOT = /^sha256-[0-9a-f]{64}$/;
const SIDECAR_DIGEST_FIELDS = ['stateRoot', 'objectRoot', 'commitDigest', 'knowledgeRoot'] as const;
const PROP_IS_ENUM = Object.prototype.propertyIsEnumerable;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(RegExp.prototype, 'source')?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength')?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
    : undefined;
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag,
)?.get;
const DATA_VIEW_BUFFER = Object.getOwnPropertyDescriptor(DataView.prototype, 'buffer')?.get;
const WEAK_PROBE: object = {};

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

export type Validation<T> = { ok: true; value: T } | { ok: false; errors: KarIssue[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function hasBuiltinBrand(value: object): boolean {
  for (const [fn, arg] of [
    [DATE_GET_TIME, []],
    [MAP_HAS, [undefined]],
    [SET_HAS, [undefined]],
    [WEAK_MAP_HAS, [WEAK_PROBE]],
    [WEAK_SET_HAS, [WEAK_PROBE]],
    [STRING_VALUE_OF, []],
    [NUMBER_VALUE_OF, []],
    [BOOLEAN_VALUE_OF, []],
    [SYMBOL_VALUE_OF, []],
    [BIGINT_VALUE_OF, []],
  ] as const) {
    try {
      REFLECT_APPLY(fn as (this: unknown, ...args: unknown[]) => unknown, value, [...arg]);
      return true;
    } catch {
      // not this built-in type
    }
  }
  for (const getter of [REGEXP_SOURCE, ARRAY_BUFFER_BYTE_LENGTH, SHARED_ARRAY_BUFFER_BYTE_LENGTH, DATA_VIEW_BUFFER]) {
    if (!getter) continue;
    try {
      REFLECT_APPLY(getter, value, []);
      return true;
    } catch {
      // not this built-in type
    }
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined) return true;
    } catch {
      // not TypedArray
    }
  }
  const errorIsError = (Error as unknown as { isError?: (v: unknown) => boolean }).isError;
  if (typeof errorIsError === 'function' && errorIsError(value)) return true;
  if (value instanceof Error) return true;
  if (typeof errorIsError !== 'function' && typeof structuredClone === 'function') {
    try {
      return structuredClone(value) instanceof Error;
    } catch {
      // fall through
    }
  }
  try {
    return REFLECT_APPLY(OBJ_TO_STRING, value, []) === '[object Error]';
  } catch {
    return true;
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) {
      if (OBJ_GET_PROTOTYPE_OF(proto) !== null) return false;
      if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') return false;
    }
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

type ReadFieldResult = { ok: true; present: boolean; value: unknown } | { ok: false };

function readOwnEnumerableField(record: Record<string, unknown>, key: string): ReadFieldResult {
  try {
    if (!Object.prototype.hasOwnProperty.call(record, key)) {
      return { ok: true, present: false, value: undefined };
    }
    if (!REFLECT_APPLY(PROP_IS_ENUM, record, [key])) {
      return { ok: true, present: false, value: undefined };
    }
    return { ok: true, present: true, value: record[key] };
  } catch {
    return { ok: false };
  }
}

function issue(code: string, path: string, message: string): KarIssue {
  return { code, path, message };
}

function fail(errors: KarIssue[]): Validation<never> {
  return { ok: false, errors };
}

export function validateKarSidecar(input: unknown): Validation<KarSidecarV1> {
  if (!isPlainRecord(input)) return fail([issue('KAR_SIDECAR_INVALID', '', 'A KAR sidecar must be an object.')]);
  const errors: KarIssue[] = [];

  const versionField = readOwnEnumerableField(input, 'version');
  if (!versionField.ok) {
    return fail([issue('KAR_SIDECAR_INVALID', 'version', 'Sidecar version could not be read.')]);
  }
  if (!versionField.present || versionField.value !== 1) {
    errors.push(issue('KAR_SIDECAR_INVALID', 'version', 'Sidecar version must be 1.'));
  }

  const digests: Record<(typeof SIDECAR_DIGEST_FIELDS)[number], string> = {
    stateRoot: '',
    objectRoot: '',
    commitDigest: '',
    knowledgeRoot: '',
  };
  for (const field of SIDECAR_DIGEST_FIELDS) {
    const read = readOwnEnumerableField(input, field);
    if (!read.ok) {
      return fail([issue('KAR_SIDECAR_INVALID', field, `Sidecar ${field} could not be read.`)]);
    }
    if (!read.present || typeof read.value !== 'string' || !ROOT.test(read.value)) {
      errors.push(issue('KAR_SIDECAR_INVALID', field, `${field} must be a sha256 digest.`));
    } else {
      digests[field] = read.value;
    }
  }

  const graphField = readOwnEnumerableField(input, 'graph');
  if (!graphField.ok) {
    return fail([issue('KAR_GRAPH_INVALID', 'graph', 'The committed evidence graph could not be read.')]);
  }
  let graph: ReturnType<typeof prepareGraph> = null;
  if (graphField.present) {
    try {
      graph = prepareGraph(graphField.value);
    } catch {
      graph = null;
    }
  }
  if (!graph) {
    errors.push(issue('KAR_GRAPH_INVALID', 'graph', 'The committed evidence graph is not valid.'));
    return fail(errors);
  }
  if (errors.length > 0) return fail(errors);
  if (graph.knowledgeRoot !== digests.knowledgeRoot) {
    return fail([issue(
      'KAR_GRAPH_NOT_BOUND',
      'knowledgeRoot',
      'Sidecar knowledgeRoot does not equal the committed evidence graph knowledgeRoot.',
    )]);
  }
  return {
    ok: true,
    value: {
      version: 1,
      stateRoot: digests.stateRoot,
      objectRoot: digests.objectRoot,
      commitDigest: digests.commitDigest,
      knowledgeRoot: digests.knowledgeRoot,
      graph,
    },
  };
}

export function validateKarPlan(input: unknown): Validation<Plan> {
  const plan = validatePlan(input);
  if (!plan) {
    return fail([issue('KAR_PLAN_INVALID', '', 'The plan is not a valid KAR plan.')]);
  }
  return { ok: true, value: plan };
}

export function validateKarResult(input: unknown): Validation<KarResult> {
  const certificate = certificateOf(input);
  if (!certificate) {
    return fail([issue('KAR_RESULT_INVALID', '', 'The value is not a KAR result or evaluation certificate.')]);
  }
  return { ok: true, value: certificate };
}

export function certificateOf(input: unknown): KarResult | null {
  return certificateOfRecord(input, new Set());
}

function certificateOfRecord(input: unknown, seen: Set<object>): KarResult | null {
  if (!isRecord(input)) return null;
  if (seen.has(input)) return null;
  seen.add(input);
  if (isRecord(input.certificate)) return certificateOfRecord(input.certificate, seen);
  if (input.version !== KAR_VERSION) return null;
  if (typeof input.status !== 'string' || !STATUSES.includes(input.status as Status)) return null;
  if (!stringArray(input.evidenceIds)) return null;
  if (!Array.isArray(input.choices) || !Array.isArray(input.witnesses)) return null;
  if (!isRecord(input.frontiers) || !isRecord(input.decision) || !isRecord(input.roots)) return null;
  for (const frontier of FRONTIERS) {
    if (!stringArray(input.frontiers[frontier])) return null;
  }
  const decision = input.decision as Decision;
  if (decision.status !== input.status) return null;
  for (const name of [
    'knowledgeRoot', 'semanticRoot', 'queryRoot', 'planRoot', 'anchorRoot', 'frontierRoot',
    'frontierWitnessRoot', 'evidenceSetRoot', 'decisionRoot', 'karRoot',
  ]) {
    if (typeof input.roots[name] !== 'string' || !ROOT.test(input.roots[name] as string)) return null;
  }
  return input as unknown as KarResult;
}

function stringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}
