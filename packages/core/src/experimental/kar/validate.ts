import { hasBuiltInSlot } from '../../utils/builtin_slots.js';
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

export type Validation<T> =
  { ok: true; value: T } | { ok: false; errors: KarIssue[] };

const TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const ERROR_IS_ERROR = (Error as { isError?: (value: unknown) => boolean })
  .isError;

function hasExoticBrand(value: object): boolean {
  if (hasBuiltInSlot(value)) return true;
  if (typeof ERROR_IS_ERROR === 'function') {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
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
  const certificate = certificateOf(input);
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
  for (const name of [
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
  ]) {
    const rootValue = ownField(roots, name);
    if (typeof rootValue !== 'string' || !ROOT.test(rootValue)) return null;
  }
  return input as unknown as KarResult;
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
