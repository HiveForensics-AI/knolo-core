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
const MAX_JSON_DEPTH = 128;
const SIDECAR_FIELDS = ['version', 'stateRoot', 'objectRoot', 'commitDigest', 'knowledgeRoot', 'graph'] as const;
const CERTIFICATE_FIELDS = ['version', 'status', 'evidenceIds', 'choices', 'frontiers', 'witnesses', 'decision', 'roots'] as const;
const ROOT_FIELDS = [
  'knowledgeRoot', 'semanticRoot', 'queryRoot', 'planRoot', 'anchorRoot', 'frontierRoot',
  'frontierWitnessRoot', 'evidenceSetRoot', 'decisionRoot', 'karRoot',
] as const;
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

export function hasOwn(record: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (ArrayBuffer.isView(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function isStrictJsonValue(value: unknown, maxDepth = MAX_JSON_DEPTH): boolean {
  const active = new Set<object>();
  const walk = (node: unknown, depth: number): boolean => {
    if (node === null || typeof node === 'boolean' || typeof node === 'string') return true;
    if (typeof node === 'number') return Number.isFinite(node) && !Object.is(node, -0);
    if (typeof node !== 'object') return false;
    if (depth >= maxDepth || active.has(node)) return false;
    if (Array.isArray(node)) {
      if (Object.keys(node).length !== node.length) return false;
      active.add(node);
      for (let index = 0; index < node.length; index += 1) {
        if (!hasOwn(node, String(index)) || !walk(node[index], depth + 1)) {
          active.delete(node);
          return false;
        }
      }
      active.delete(node);
      return true;
    }
    if (!isPlainObject(node)) return false;
    active.add(node);
    for (const key of Object.keys(node)) {
      if (!walk(node[key], depth + 1)) {
        active.delete(node);
        return false;
      }
    }
    active.delete(node);
    return true;
  };
  return walk(value, 0);
}

function onlyKeys(record: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(record).every((key) => allowed.includes(key));
}

function issue(code: string, path: string, message: string): KarIssue {
  return { code, path, message };
}

function fail(errors: KarIssue[]): Validation<never> {
  return { ok: false, errors };
}

export function validateKarSidecar(input: unknown): Validation<KarSidecarV1> {
  if (!isPlainObject(input)) return fail([issue('KAR_SIDECAR_INVALID', '', 'A KAR sidecar must be an object.')]);
  const errors: KarIssue[] = [];
  for (const key of Object.keys(input)) {
    if (!(SIDECAR_FIELDS as readonly string[]).includes(key)) {
      errors.push(issue('KAR_SIDECAR_INVALID', key, `Unexpected sidecar field ${key}.`));
    }
  }
  if (input.version !== 1) errors.push(issue('KAR_SIDECAR_INVALID', 'version', 'Sidecar version must be 1.'));
  for (const field of ['stateRoot', 'objectRoot', 'commitDigest', 'knowledgeRoot'] as const) {
    if (typeof input[field] !== 'string' || !ROOT.test(input[field])) {
      errors.push(issue('KAR_SIDECAR_INVALID', field, `${field} must be a sha256 digest.`));
    }
  }
  const graph = prepareGraph(input.graph);
  if (!graph) {
    errors.push(issue('KAR_GRAPH_INVALID', 'graph', 'The committed evidence graph is not valid.'));
    return fail(errors);
  }
  if (errors.length > 0) return fail(errors);
  if (graph.knowledgeRoot !== input.knowledgeRoot) {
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
      stateRoot: input.stateRoot as string,
      objectRoot: input.objectRoot as string,
      commitDigest: input.commitDigest as string,
      knowledgeRoot: input.knowledgeRoot as string,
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

export function rawCertificateOf(input: unknown): KarResult | null {
  if (!isPlainObject(input) || !isStrictJsonValue(input)) return null;
  if (!onlyKeys(input, CERTIFICATE_FIELDS)) return null;
  if (input.version !== KAR_VERSION) return null;
  if (typeof input.status !== 'string' || !STATUSES.includes(input.status as Status)) return null;
  if (!stringArray(input.evidenceIds)) return null;
  if (!Array.isArray(input.choices) || !Array.isArray(input.witnesses)) return null;
  if (!isPlainObject(input.frontiers) || !isPlainObject(input.decision) || !isPlainObject(input.roots)) return null;
  if (!onlyKeys(input.frontiers, FRONTIERS)) return null;
  for (const frontier of FRONTIERS) {
    if (!stringArray(input.frontiers[frontier])) return null;
  }
  const decision = input.decision as Decision;
  if (decision.status !== input.status) return null;
  if (!onlyKeys(input.roots, ROOT_FIELDS)) return null;
  for (const name of ROOT_FIELDS) {
    if (typeof input.roots[name] !== 'string' || !ROOT.test(input.roots[name] as string)) return null;
  }
  return input as unknown as KarResult;
}

export function certificateOf(input: unknown): KarResult | null {
  if (!isPlainObject(input)) return null;
  if (hasOwn(input, 'certificate')) {
    const inner = input.certificate;
    if (!isPlainObject(inner) || hasOwn(inner, 'certificate')) return null;
    return rawCertificateOf(inner);
  }
  return rawCertificateOf(input);
}

function stringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}
