import { resolveAnchor } from './anchor.js';
import { canonicalize } from './canonicalize.js';
import { closeFrontiers } from './closure.js';
import { coversPlan } from './cover.js';
import { evaluateBound } from './evaluate.js';
import { validatePlan } from './plan.js';
import type { KarSession } from './session.js';
import {
  FRONTIERS,
  KAR_VERSION,
  type CoveragePair,
  type Decision,
  type EvidenceChoice,
  type Frontier,
  type KarEvaluation,
  type KarResult,
  type KarSelectedEvidence,
  type PathStep,
  type Plan,
  type Rational,
  type Roots,
  type Status,
  type Witness,
} from './types.js';

export type KarExplanationEvidence = {
  evidenceId: string;
  frontier: Frontier;
  selected: boolean;
  anchorId: string | null;
  path: Witness['path'];
  relations: string[];
  applicable: boolean | null;
  requirements: string[];
  necessaryForSelectedSet: boolean | null;
  reason: string;
};

export type KarExplanation = {
  status: Status;
  anchor: {
    mode: string | null;
    procedure: string | null;
    witness: { nodeId: string; queryTerm?: string }[] | null;
    anchorRoot: string | null;
  };
  grounding: string | null;
  frontiers: Record<Frontier, string[]>;
  selectedEvidence: KarSelectedEvidence[];
  evidence: KarExplanationEvidence[];
  coverage: KarResult['decision']['coverage'] | null;
  abstention: { status: Status; reason: string } | null;
  bound: { code: string; reason: string } | null;
  roots: KarResult['roots'] | null;
  lines: string[];
};

const FRONTIER_LABEL: Record<Frontier, string> = {
  F_S: 'SUPPORT',
  F_O: 'OPPOSITION',
  F_Q: 'QUALIFICATION',
  F_T: 'TEMPORAL',
  F_A: 'AUTHORITY',
};

const FRONTIER_SET: ReadonlySet<string> = new Set(FRONTIERS);

const STATUS_KEYS = {
  SATISFIED: true,
  UNSATISFIED_EVIDENCE_REQUIREMENTS: true,
  SEARCH_BOUND_EXCEEDED: true,
  CLOSURE_BOUND_EXCEEDED: true,
  ANCHOR_REJECTED: true,
  GRAPH_NOT_BOUND: true,
  GRAPH_INVALID: true,
  PLAN_INVALID: true,
} as const satisfies Record<Status, true>;

const STATUS_SET: ReadonlySet<string> = new Set(Object.keys(STATUS_KEYS));

const ROOT_KEY_RECORD = {
  knowledgeRoot: true,
  semanticRoot: true,
  queryRoot: true,
  planRoot: true,
  anchorRoot: true,
  frontierRoot: true,
  frontierWitnessRoot: true,
  evidenceSetRoot: true,
  decisionRoot: true,
  karRoot: true,
} as const satisfies Record<keyof Roots, true>;

const ROOT_KEYS = Object.keys(ROOT_KEY_RECORD) as (keyof Roots)[];
const ROOT_KEY_SET: ReadonlySet<string> = new Set(ROOT_KEYS);

const ROOT_PATTERN = /^sha256-[0-9a-f]{64}$/;

function keySet<T extends object>(
  record: Record<keyof T, true>
): ReadonlySet<string> {
  return new Set(Object.keys(record));
}

const CERTIFICATE_KEYS = keySet<KarResult>({
  version: true,
  status: true,
  evidenceIds: true,
  choices: true,
  frontiers: true,
  witnesses: true,
  decision: true,
  roots: true,
} satisfies Record<keyof KarResult, true>);

const EVALUATION_KEYS = keySet<KarEvaluation>({
  experimental: true,
  api: true,
  version: true,
  status: true,
  code: true,
  proposition: true,
  plan: true,
  image: true,
  frontiers: true,
  selectedEvidence: true,
  witnesses: true,
  certificate: true,
} satisfies Record<keyof KarEvaluation, true>);

const DECISION_KEYS = keySet<Decision>({
  status: true,
  profile: true,
  cardinality: true,
  coverage: true,
  redundancy: true,
} satisfies Record<keyof Decision, true>);

const COVERAGE_PAIR_KEYS = keySet<CoveragePair>({
  covered: true,
  required: true,
} satisfies Record<keyof CoveragePair, true>);
const RATIONAL_KEYS = keySet<Rational>({
  numerator: true,
  denominator: true,
} satisfies Record<keyof Rational, true>);
const CHOICE_KEYS = keySet<EvidenceChoice>({
  evidenceId: true,
  frontiers: true,
} satisfies Record<keyof EvidenceChoice, true>);
const WITNESS_KEYS = keySet<Witness>({
  evidenceId: true,
  frontier: true,
  anchorId: true,
  path: true,
} satisfies Record<keyof Witness, true>);
const PATH_STEP_KEYS = keySet<PathStep>({
  node: true,
  relation: true,
} satisfies Record<keyof PathStep, true>);
const SELECTED_EVIDENCE_KEYS = keySet<KarSelectedEvidence>({
  id: true,
  source: true,
  text: true,
  metadata: true,
  frontiers: true,
} satisfies Record<keyof KarSelectedEvidence, true>);

const MAX_METADATA_DEPTH = 64;
const MAX_METADATA_NODES = 10_000;
const MAX_PLAN_DEPTH = 64;
const MAX_PLAN_NODES = 10_000;
const MAX_ARRAY_LENGTH = 0xffffffff;

// Captured at module load so caller-supplied getters are invoked without
// looking up Function.prototype.call (which a getter can override on itself).
const reflectApply: typeof Reflect.apply = Reflect.apply;
// Object.hasOwn is ES2022 while this package compiles against lib ES2021, so own
// descriptor fields are checked through the captured intrinsic hasOwnProperty.
const objectHasOwnProperty = Object.prototype.hasOwnProperty;
function hasOwnField(target: object, key: PropertyKey): boolean {
  return reflectApply(objectHasOwnProperty, target, [key]) as boolean;
}
const mapPrototypeHas = Map.prototype.has;
const mapPrototypeGet = Map.prototype.get;
const mapPrototypeEntries = Map.prototype.entries;
const mapPrototypeKeys = Map.prototype.keys;

function defineOwnValue(
  target: object,
  key: PropertyKey,
  value: unknown
): void {
  // Null-prototype descriptor: a literal descriptor would inherit get/set if
  // Object.prototype.get or Object.prototype.set is polluted, making it invalid.
  const descriptor = Object.create(null) as PropertyDescriptor;
  descriptor.value = value;
  descriptor.enumerable = true;
  descriptor.writable = true;
  descriptor.configurable = true;
  Object.defineProperty(target, key, descriptor);
}

function safeIsArray(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    // Touch prototype inside try/catch so revoked Proxies return false instead
    // of leaking a raw V8 TypeError. The prototype itself is deliberately not
    // constrained: every read goes through own enumerable property descriptors,
    // so inherited fields are never observed, while certificates copied onto a
    // custom prototype stay acceptable.
    Object.getPrototypeOf(value);
    return true;
  } catch {
    return false;
  }
}

function isCrossRealmObjectPrototype(proto: object): boolean {
  if (Object.getPrototypeOf(proto) !== null) return false;
  const ctorDesc = Object.getOwnPropertyDescriptor(proto, 'constructor');
  if (
    !ctorDesc ||
    !hasOwnField(ctorDesc, 'value') ||
    typeof ctorDesc.value !== 'function'
  ) {
    return false;
  }
  const ctor = ctorDesc.value;
  const ctorProtoDesc = Object.getOwnPropertyDescriptor(ctor, 'prototype');
  if (
    !ctorProtoDesc ||
    !hasOwnField(ctorProtoDesc, 'value') ||
    ctorProtoDesc.value !== proto
  ) {
    return false;
  }
  const fnProto = Object.getPrototypeOf(ctor);
  if (!fnProto || Object.getPrototypeOf(fnProto) !== proto) {
    return false;
  }
  const toStringDesc = Object.getOwnPropertyDescriptor(proto, 'toString');
  const hasOwnDesc = Object.getOwnPropertyDescriptor(proto, 'hasOwnProperty');
  return (
    Boolean(
      toStringDesc &&
      hasOwnField(toStringDesc, 'value') &&
      typeof toStringDesc.value === 'function'
    ) &&
    Boolean(
      hasOwnDesc &&
      hasOwnField(hasOwnDesc, 'value') &&
      typeof hasOwnDesc.value === 'function'
    )
  );
}

function isStrictPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto === Object.prototype || proto === null) return true;
    return isCrossRealmObjectPrototype(proto);
  } catch {
    return false;
  }
}

function readDescriptorValue(
  target: object,
  descriptor: PropertyDescriptor
): { ok: true; value: unknown } | { ok: false } {
  if (hasOwnField(descriptor, 'get') || hasOwnField(descriptor, 'set')) {
    if (!descriptor.get) return { ok: true, value: undefined };
    try {
      return { ok: true, value: reflectApply(descriptor.get, target, []) };
    } catch {
      return { ok: false };
    }
  }
  return { ok: true, value: descriptor.value };
}

/**
 * Collects every own enumerable descriptor of a closed-schema object in a
 * single pass before invoking any getter. Returns null when any own key
 * (string or symbol) is outside allowed, is non-enumerable, or throws (e.g.
 * revoked Proxy).
 */
function collectOwnEnumerableDescriptors(
  record: Record<string, unknown>,
  allowed: ReadonlySet<string>,
  precomputedKeys?: (string | symbol)[]
): Map<string, PropertyDescriptor> | null {
  let keys: (string | symbol)[];
  if (precomputedKeys !== undefined) {
    keys = precomputedKeys;
  } else {
    try {
      keys = Reflect.ownKeys(record);
    } catch {
      return null;
    }
  }
  const descriptors = new Map<string, PropertyDescriptor>();
  for (const key of keys) {
    if (typeof key !== 'string' || !allowed.has(key)) return null;
    let descriptor: PropertyDescriptor | undefined;
    try {
      descriptor = Object.getOwnPropertyDescriptor(record, key);
    } catch {
      return null;
    }
    if (descriptor === undefined || descriptor.enumerable !== true) return null;
    descriptors.set(key, descriptor);
  }
  return descriptors;
}

/**
 * Optional own property: { ok: false } when the key exists but is not an own
 * enumerable property (or descriptor/getter access throws); otherwise the
 * single-read value read directly from the descriptor without a second Proxy trap.
 */
function optionalEnumerableOwn(
  record: Record<string, unknown>,
  key: string
): { ok: true; present: boolean; value: unknown } | { ok: false } {
  let descriptor: PropertyDescriptor | undefined;
  try {
    descriptor = Object.getOwnPropertyDescriptor(record, key);
  } catch {
    return { ok: false };
  }
  if (descriptor === undefined)
    return { ok: true, present: false, value: undefined };
  if (descriptor.enumerable !== true) return { ok: false };
  const read = readDescriptorValue(record, descriptor);
  if (!read.ok) return { ok: false };
  return { ok: true, present: true, value: read.value };
}

function readOwn(record: Record<string, unknown>, key: string): unknown {
  const own = optionalEnumerableOwn(record, key);
  return own.ok && own.present ? own.value : undefined;
}

function isNonNegativeSafeInt(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    !Object.is(value, -0)
  );
}

function isFrontier(value: unknown): value is Frontier {
  return typeof value === 'string' && FRONTIER_SET.has(value);
}

function isStatus(value: unknown): value is Status {
  return typeof value === 'string' && STATUS_SET.has(value);
}

function isRootDigest(value: unknown): value is string {
  return typeof value === 'string' && ROOT_PATTERN.test(value);
}

function snapshotDenseArray(
  value: unknown,
  options?: { rejectAccessors?: boolean; maxLength?: number }
): unknown[] | null {
  if (!safeIsArray(value)) return null;
  let lengthDesc: PropertyDescriptor | undefined;
  try {
    lengthDesc = Object.getOwnPropertyDescriptor(value, 'length');
  } catch {
    return null;
  }
  const length =
    lengthDesc && hasOwnField(lengthDesc, 'value')
      ? lengthDesc.value
      : undefined;
  if (
    typeof length !== 'number' ||
    !Number.isSafeInteger(length) ||
    length < 0 ||
    Object.is(length, -0) ||
    length > MAX_ARRAY_LENGTH
  ) {
    return null;
  }
  if (options?.maxLength !== undefined && length > options.maxLength)
    return null;
  let keys: (string | symbol)[];
  try {
    keys = Reflect.ownKeys(value);
  } catch {
    return null;
  }
  if (options?.maxLength !== undefined && keys.length > options.maxLength + 1)
    return null;
  // Reject symbol keys, extra named properties, and non-enumerable indexes.
  // Reflect.ownKeys only lists keys that exist, so sparse arrays stay cheap,
  // and each descriptor is captured once before reading values.
  const descriptors = new Map<number, PropertyDescriptor>();
  for (const key of keys) {
    if (key === 'length') continue;
    if (typeof key !== 'string') return null;
    const index = Number(key);
    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= length ||
      String(index) !== key
    )
      return null;
    let descriptor: PropertyDescriptor | undefined;
    try {
      descriptor = Object.getOwnPropertyDescriptor(value, key);
    } catch {
      return null;
    }
    if (!descriptor || descriptor.enumerable !== true) return null;
    if (options?.rejectAccessors && !hasOwnField(descriptor, 'value'))
      return null;
    descriptors.set(index, descriptor);
  }
  if (descriptors.size !== length) return null;
  const out: unknown[] = [];
  for (let i = 0; i < length; i += 1) {
    const descriptor = descriptors.get(i);
    if (!descriptor) return null;
    const read = readDescriptorValue(value, descriptor);
    if (!read.ok) return null;
    out.push(read.value);
  }
  return out;
}

function snapshotStringArray(value: unknown): string[] | null {
  const raw = snapshotDenseArray(value);
  if (!raw) return null;
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') return null;
    out.push(item);
  }
  return out;
}

function snapshotFrontierArray(value: unknown): Frontier[] | null {
  const raw = snapshotDenseArray(value);
  if (!raw) return null;
  const out: Frontier[] = [];
  for (const item of raw) {
    if (!isFrontier(item)) return null;
    out.push(item);
  }
  return out;
}

function snapshotFrontiersRecord(
  value: unknown
): Record<Frontier, string[]> | null {
  if (!isPlainObject(value)) return null;
  const descriptors = collectOwnEnumerableDescriptors(value, FRONTIER_SET);
  if (!descriptors) return null;
  const out = {} as Record<Frontier, string[]>;
  for (const frontier of FRONTIERS) {
    const desc = descriptors.get(frontier);
    if (!desc) return null;
    const read = readDescriptorValue(value, desc);
    if (!read.ok) return null;
    const list = snapshotStringArray(read.value);
    if (!list) return null;
    defineOwnValue(out, frontier, list);
  }
  return out;
}

function snapshotRoots(value: unknown): Roots | null {
  if (!isPlainObject(value)) return null;
  const descriptors = collectOwnEnumerableDescriptors(value, ROOT_KEY_SET);
  if (!descriptors) return null;
  const out = {} as Record<keyof Roots, string>;
  for (const name of ROOT_KEYS) {
    const desc = descriptors.get(name);
    if (!desc) return null;
    const read = readDescriptorValue(value, desc);
    if (!read.ok || !isRootDigest(read.value)) return null;
    defineOwnValue(out, name, read.value);
  }
  return out;
}

function snapshotCoverage(
  value: unknown
): Record<Frontier, CoveragePair> | null {
  if (!isPlainObject(value)) return null;
  const descriptors = collectOwnEnumerableDescriptors(value, FRONTIER_SET);
  if (!descriptors) return null;
  const out = {} as Record<Frontier, CoveragePair>;
  for (const frontier of FRONTIERS) {
    const desc = descriptors.get(frontier);
    if (!desc) return null;
    const pairRead = readDescriptorValue(value, desc);
    if (!pairRead.ok || !isPlainObject(pairRead.value)) return null;
    const pair = pairRead.value;
    const pairDescs = collectOwnEnumerableDescriptors(pair, COVERAGE_PAIR_KEYS);
    if (!pairDescs) return null;
    const coveredDesc = pairDescs.get('covered');
    const requiredDesc = pairDescs.get('required');
    if (!coveredDesc || !requiredDesc) return null;
    const coveredRead = readDescriptorValue(pair, coveredDesc);
    const requiredRead = readDescriptorValue(pair, requiredDesc);
    if (!coveredRead.ok || !requiredRead.ok) return null;
    if (
      !isNonNegativeSafeInt(coveredRead.value) ||
      !isNonNegativeSafeInt(requiredRead.value)
    )
      return null;
    defineOwnValue(out, frontier, {
      covered: coveredRead.value,
      required: requiredRead.value,
    });
  }
  return out;
}

function snapshotRational(value: unknown): Rational | null {
  if (!isPlainObject(value)) return null;
  const descriptors = collectOwnEnumerableDescriptors(value, RATIONAL_KEYS);
  if (!descriptors) return null;
  const numDesc = descriptors.get('numerator');
  const denDesc = descriptors.get('denominator');
  if (!numDesc || !denDesc) return null;
  const numRead = readDescriptorValue(value, numDesc);
  const denRead = readDescriptorValue(value, denDesc);
  if (!numRead.ok || !denRead.ok) return null;
  if (
    !isNonNegativeSafeInt(numRead.value) ||
    !isNonNegativeSafeInt(denRead.value) ||
    denRead.value <= 0
  )
    return null;
  return { numerator: numRead.value, denominator: denRead.value };
}

function snapshotDecision(
  value: unknown,
  expectedStatus: Status
): Decision | null {
  if (!isPlainObject(value)) return null;
  const descriptors = collectOwnEnumerableDescriptors(value, DECISION_KEYS);
  if (!descriptors) return null;
  const statusDesc = descriptors.get('status');
  const profileDesc = descriptors.get('profile');
  const cardinalityDesc = descriptors.get('cardinality');
  const coverageDesc = descriptors.get('coverage');
  if (!statusDesc || !profileDesc || !cardinalityDesc || !coverageDesc)
    return null;
  const statusRead = readDescriptorValue(value, statusDesc);
  if (!statusRead.ok || statusRead.value !== expectedStatus) return null;
  const profileRead = readDescriptorValue(value, profileDesc);
  if (!profileRead.ok || typeof profileRead.value !== 'string') return null;
  const cardinalityRead = readDescriptorValue(value, cardinalityDesc);
  if (!cardinalityRead.ok || !isNonNegativeSafeInt(cardinalityRead.value))
    return null;
  const coverageRead = readDescriptorValue(value, coverageDesc);
  if (!coverageRead.ok) return null;
  const coverage = snapshotCoverage(coverageRead.value);
  if (!coverage) return null;
  const decision: Decision = {
    status: expectedStatus,
    profile: profileRead.value,
    cardinality: cardinalityRead.value,
    coverage,
  };
  const redundancyDesc = descriptors.get('redundancy');
  if (redundancyDesc !== undefined) {
    const redundancyRead = readDescriptorValue(value, redundancyDesc);
    if (!redundancyRead.ok) return null;
    const redundancy = snapshotRational(redundancyRead.value);
    if (!redundancy) return null;
    defineOwnValue(decision, 'redundancy', redundancy);
  }
  return decision;
}

function snapshotChoices(value: unknown): EvidenceChoice[] | null {
  const raw = snapshotDenseArray(value);
  if (!raw) return null;
  const out: EvidenceChoice[] = [];
  for (const item of raw) {
    if (!isPlainObject(item)) return null;
    const descriptors = collectOwnEnumerableDescriptors(item, CHOICE_KEYS);
    if (!descriptors) return null;
    const idDesc = descriptors.get('evidenceId');
    const frontiersDesc = descriptors.get('frontiers');
    if (!idDesc || !frontiersDesc) return null;
    const idRead = readDescriptorValue(item, idDesc);
    if (!idRead.ok || typeof idRead.value !== 'string') return null;
    const frontiersRead = readDescriptorValue(item, frontiersDesc);
    if (!frontiersRead.ok) return null;
    const frontiers = snapshotFrontierArray(frontiersRead.value);
    if (!frontiers) return null;
    out.push({ evidenceId: idRead.value, frontiers });
  }
  return out;
}

function snapshotPathStep(value: unknown): PathStep | null {
  if (!isPlainObject(value)) return null;
  const descriptors = collectOwnEnumerableDescriptors(value, PATH_STEP_KEYS);
  if (!descriptors) return null;
  const nodeDesc = descriptors.get('node');
  if (!nodeDesc) return null;
  const nodeRead = readDescriptorValue(value, nodeDesc);
  if (!nodeRead.ok || typeof nodeRead.value !== 'string') return null;
  const step: PathStep = { node: nodeRead.value };
  const relationDesc = descriptors.get('relation');
  if (relationDesc !== undefined) {
    const relationRead = readDescriptorValue(value, relationDesc);
    if (!relationRead.ok || typeof relationRead.value !== 'string') return null;
    defineOwnValue(step, 'relation', relationRead.value);
  }
  return step;
}

function snapshotWitnesses(value: unknown): Witness[] | null {
  const raw = snapshotDenseArray(value);
  if (!raw) return null;
  const out: Witness[] = [];
  for (const item of raw) {
    if (!isPlainObject(item)) return null;
    const descriptors = collectOwnEnumerableDescriptors(item, WITNESS_KEYS);
    if (!descriptors) return null;
    const idDesc = descriptors.get('evidenceId');
    const frontierDesc = descriptors.get('frontier');
    const anchorDesc = descriptors.get('anchorId');
    const pathDesc = descriptors.get('path');
    if (!idDesc || !frontierDesc || !anchorDesc || !pathDesc) return null;
    const idRead = readDescriptorValue(item, idDesc);
    if (!idRead.ok || typeof idRead.value !== 'string') return null;
    const frontierRead = readDescriptorValue(item, frontierDesc);
    if (!frontierRead.ok || !isFrontier(frontierRead.value)) return null;
    const anchorRead = readDescriptorValue(item, anchorDesc);
    if (
      !anchorRead.ok ||
      (anchorRead.value !== null && typeof anchorRead.value !== 'string')
    )
      return null;
    const pathRead = readDescriptorValue(item, pathDesc);
    if (!pathRead.ok) return null;
    const rawPath = snapshotDenseArray(pathRead.value);
    if (!rawPath) return null;
    const path: PathStep[] = [];
    for (const rawStep of rawPath) {
      const step = snapshotPathStep(rawStep);
      if (!step) return null;
      path.push(step);
    }
    out.push({
      evidenceId: idRead.value,
      frontier: frontierRead.value,
      anchorId: anchorRead.value,
      path,
    });
  }
  return out;
}

function snapshotCertificate(
  value: unknown,
  precomputedKeys?: (string | symbol)[]
): KarResult | null {
  if (!isPlainObject(value)) return null;
  const descriptors = collectOwnEnumerableDescriptors(
    value,
    CERTIFICATE_KEYS,
    precomputedKeys
  );
  if (!descriptors) return null;
  for (const key of CERTIFICATE_KEYS) {
    if (!descriptors.has(key)) return null;
  }
  const versionRead = readDescriptorValue(value, descriptors.get('version')!);
  if (!versionRead.ok || versionRead.value !== KAR_VERSION) return null;
  const statusRead = readDescriptorValue(value, descriptors.get('status')!);
  if (!statusRead.ok || !isStatus(statusRead.value)) return null;
  const evidenceIdsRead = readDescriptorValue(
    value,
    descriptors.get('evidenceIds')!
  );
  if (!evidenceIdsRead.ok) return null;
  const evidenceIds = snapshotStringArray(evidenceIdsRead.value);
  if (!evidenceIds) return null;
  const choicesRead = readDescriptorValue(value, descriptors.get('choices')!);
  if (!choicesRead.ok) return null;
  const choices = snapshotChoices(choicesRead.value);
  if (!choices) return null;
  const frontiersRead = readDescriptorValue(
    value,
    descriptors.get('frontiers')!
  );
  if (!frontiersRead.ok) return null;
  const frontiers = snapshotFrontiersRecord(frontiersRead.value);
  if (!frontiers) return null;
  const witnessesRead = readDescriptorValue(
    value,
    descriptors.get('witnesses')!
  );
  if (!witnessesRead.ok) return null;
  const witnesses = snapshotWitnesses(witnessesRead.value);
  if (!witnesses) return null;
  const decisionRead = readDescriptorValue(value, descriptors.get('decision')!);
  if (!decisionRead.ok) return null;
  const decision = snapshotDecision(decisionRead.value, statusRead.value);
  if (!decision) return null;
  const rootsRead = readDescriptorValue(value, descriptors.get('roots')!);
  if (!rootsRead.ok) return null;
  const roots = snapshotRoots(rootsRead.value);
  if (!roots) return null;
  return {
    version: versionRead.value,
    status: statusRead.value,
    evidenceIds,
    choices,
    frontiers,
    witnesses,
    decision,
    roots,
  };
}

/**
 * Deep defensive clone of JSON-like metadata. Reads each own enumerable
 * property once (descriptor value), rejects cycles, symbols, accessors,
 * non-plain objects, sparse arrays, -0, and non-JSON primitives. Returns
 * { ok: false } when the value cannot be cloned safely.
 */
function cloneMetadataValue(
  value: unknown,
  ancestors: Set<object>,
  depth: number,
  state: { visited: number }
): { ok: true; value: unknown } | { ok: false } {
  state.visited += 1;
  if (state.visited > MAX_METADATA_NODES) return { ok: false };
  if (value === null) return { ok: true, value: null };
  const kind = typeof value;
  if (kind === 'string' || kind === 'boolean') return { ok: true, value };
  if (kind === 'number') {
    return Number.isFinite(value) && !Object.is(value, -0)
      ? { ok: true, value }
      : { ok: false };
  }
  if (kind !== 'object' || depth > MAX_METADATA_DEPTH) return { ok: false };
  const object = value as object;
  if (ancestors.has(object)) return { ok: false };
  ancestors.add(object);
  try {
    if (safeIsArray(object)) {
      const remaining = MAX_METADATA_NODES - state.visited;
      const items = snapshotDenseArray(object, {
        rejectAccessors: true,
        maxLength: remaining,
      });
      if (!items) return { ok: false };
      const out: unknown[] = [];
      for (const item of items) {
        const cloned = cloneMetadataValue(item, ancestors, depth + 1, state);
        if (!cloned.ok) return { ok: false };
        out.push(cloned.value);
      }
      return { ok: true, value: out };
    }
    if (!isStrictPlainObject(object)) return { ok: false };
    const keys = Reflect.ownKeys(object);
    if (keys.length > MAX_METADATA_NODES - state.visited) return { ok: false };
    const out: Record<string, unknown> = {};
    for (const key of keys) {
      if (typeof key !== 'string') return { ok: false };
      const descriptor = Object.getOwnPropertyDescriptor(object, key);
      if (
        !descriptor ||
        descriptor.enumerable !== true ||
        !hasOwnField(descriptor, 'value')
      )
        return { ok: false };
      const cloned = cloneMetadataValue(
        descriptor.value,
        ancestors,
        depth + 1,
        state
      );
      if (!cloned.ok) return { ok: false };
      defineOwnValue(out, key, cloned.value);
    }
    return { ok: true, value: out };
  } catch {
    return { ok: false };
  } finally {
    ancestors.delete(object);
  }
}

function cloneMetadata(value: unknown): Record<string, unknown> | null {
  if (!isStrictPlainObject(value)) return null;
  const cloned = cloneMetadataValue(value, new Set<object>(), 0, {
    visited: 0,
  });
  return cloned.ok ? (cloned.value as Record<string, unknown>) : null;
}

/**
 * Strict single-read JSON snapshot for rawPlan before validatePlan: eliminates
 * multi-read getter TOCTOU, rejects inherited prototypes (Object.create(plan)),
 * non-enumerable/symbol keys, sparse arrays, -0, cycles, and excessive depth/nodes.
 */
type PlanSnapshotStage =
  'root' | 'anchor' | 'witnessArray' | 'witnessItem' | 'other';

function nextPlanStage(
  stage: PlanSnapshotStage,
  key: string
): PlanSnapshotStage {
  if (stage === 'root' && key === 'anchor') return 'anchor';
  if (stage === 'anchor' && key === 'witness') return 'witnessArray';
  return 'other';
}

function snapshotPlanValue(
  value: unknown,
  ancestors: Set<object>,
  depth: number,
  state: { visited: number },
  stage: PlanSnapshotStage
): { ok: true; value: unknown } | { ok: false } {
  state.visited += 1;
  if (state.visited > MAX_PLAN_NODES) return { ok: false };
  if (value === null) return { ok: true, value: null };
  const kind = typeof value;
  if (kind === 'string' || kind === 'boolean') return { ok: true, value };
  if (kind === 'number') {
    return Number.isFinite(value) && !Object.is(value, -0)
      ? { ok: true, value }
      : { ok: false };
  }
  if (kind !== 'object' || depth > MAX_PLAN_DEPTH) return { ok: false };
  const object = value as object;
  if (ancestors.has(object)) return { ok: false };
  ancestors.add(object);
  try {
    if (safeIsArray(object)) {
      const remaining = MAX_PLAN_NODES - state.visited;
      const items = snapshotDenseArray(object, { maxLength: remaining });
      if (!items) return { ok: false };
      const itemStage: PlanSnapshotStage =
        stage === 'witnessArray' ? 'witnessItem' : 'other';
      const out: unknown[] = [];
      for (const item of items) {
        const cloned = snapshotPlanValue(
          item,
          ancestors,
          depth + 1,
          state,
          itemStage
        );
        if (!cloned.ok) return { ok: false };
        out.push(cloned.value);
      }
      return { ok: true, value: out };
    }
    if (!isStrictPlainObject(object)) return { ok: false };
    const keys = Reflect.ownKeys(object);
    if (keys.length > MAX_PLAN_NODES - state.visited) return { ok: false };
    const captured: [string, PropertyDescriptor][] = [];
    for (const key of keys) {
      if (typeof key !== 'string') return { ok: false };
      const descriptor = Object.getOwnPropertyDescriptor(object, key);
      if (!descriptor || descriptor.enumerable !== true) return { ok: false };
      captured.push([key, descriptor]);
    }
    // Null prototype: validatePlan probes omitted keys with the in operator and
    // property reads, which must never observe data properties polluted onto Object.prototype.
    const out = Object.create(null) as Record<string, unknown>;
    for (const [key, descriptor] of captured) {
      const read = readDescriptorValue(object, descriptor);
      if (!read.ok) return { ok: false };
      // Normalize the optional supplied-witness queryTerm: undefined to absence
      // before strict validation, preserving parity with validatePlan.
      if (
        stage === 'witnessItem' &&
        key === 'queryTerm' &&
        read.value === undefined
      ) {
        continue;
      }
      const cloned = snapshotPlanValue(
        read.value,
        ancestors,
        depth + 1,
        state,
        nextPlanStage(stage, key)
      );
      if (!cloned.ok) return { ok: false };
      defineOwnValue(out, key, cloned.value);
    }
    return { ok: true, value: out };
  } catch {
    return { ok: false };
  } finally {
    ancestors.delete(object);
  }
}

function snapshotRawPlan(value: unknown): unknown | null {
  if (!isStrictPlainObject(value)) return null;
  const cloned = snapshotPlanValue(
    value,
    new Set<object>(),
    0,
    { visited: 0 },
    'root'
  );
  return cloned.ok ? cloned.value : null;
}

function snapshotSelectedEvidence(
  value: unknown
): KarSelectedEvidence[] | null {
  const raw = snapshotDenseArray(value);
  if (!raw) return null;
  const out: KarSelectedEvidence[] = [];
  for (const item of raw) {
    if (!isPlainObject(item)) return null;
    const descriptors = collectOwnEnumerableDescriptors(
      item,
      SELECTED_EVIDENCE_KEYS
    );
    if (!descriptors) return null;
    const idDesc = descriptors.get('id');
    const frontiersDesc = descriptors.get('frontiers');
    if (!idDesc || !frontiersDesc) return null;
    const idRead = readDescriptorValue(item, idDesc);
    if (!idRead.ok || typeof idRead.value !== 'string') return null;
    const frontiersRead = readDescriptorValue(item, frontiersDesc);
    if (!frontiersRead.ok) return null;
    const frontiers = snapshotFrontierArray(frontiersRead.value);
    if (!frontiers) return null;
    const row: KarSelectedEvidence = { id: idRead.value, frontiers };
    const textDesc = descriptors.get('text');
    if (textDesc !== undefined) {
      const textRead = readDescriptorValue(item, textDesc);
      if (!textRead.ok) return null;
      if (textRead.value !== undefined) {
        if (typeof textRead.value !== 'string') return null;
        defineOwnValue(row, 'text', textRead.value);
      }
    }
    const sourceDesc = descriptors.get('source');
    if (sourceDesc !== undefined) {
      const sourceRead = readDescriptorValue(item, sourceDesc);
      if (!sourceRead.ok) return null;
      if (sourceRead.value !== undefined) {
        if (typeof sourceRead.value !== 'string') return null;
        defineOwnValue(row, 'source', sourceRead.value);
      }
    }
    const metadataDesc = descriptors.get('metadata');
    if (metadataDesc !== undefined) {
      const metadataRead = readDescriptorValue(item, metadataDesc);
      if (!metadataRead.ok) return null;
      if (metadataRead.value !== undefined) {
        const metadata = cloneMetadata(metadataRead.value);
        if (!metadata) return null;
        defineOwnValue(row, 'metadata', metadata);
      }
    }
    out.push(row);
  }
  return out;
}

function cloneFrontiers(
  frontiers: Record<Frontier, string[]>
): Record<Frontier, string[]> {
  return {
    F_S: [...frontiers.F_S],
    F_O: [...frontiers.F_O],
    F_Q: [...frontiers.F_Q],
    F_T: [...frontiers.F_T],
    F_A: [...frontiers.F_A],
  };
}

function cloneCoverage(
  coverage: Record<Frontier, CoveragePair>
): Record<Frontier, CoveragePair> {
  return {
    F_S: { ...coverage.F_S },
    F_O: { ...coverage.F_O },
    F_Q: { ...coverage.F_Q },
    F_T: { ...coverage.F_T },
    F_A: { ...coverage.F_A },
  };
}

/**
 * True only for objects carrying real internal Map slots. Rejects
 * Object.create(Map.prototype) and other impostors; Map.prototype.has is
 * used so an overridden own .has/.get cannot mask the check.
 */
function isRealMap(value: unknown): value is Map<unknown, unknown> {
  try {
    // instanceof walks the prototype chain, so revoked Proxies and Proxies whose
    // getPrototypeOf trap throws must be handled inside this try/catch.
    if (!(value instanceof Map)) return false;
    reflectApply(mapPrototypeHas, value, [undefined]);
    reflectApply(mapPrototypeGet, value, [undefined]);
    return true;
  } catch {
    return false;
  }
}

function mapGet(map: Map<unknown, unknown>, key: unknown): unknown {
  try {
    return reflectApply(mapPrototypeGet, map, [key]);
  } catch {
    return undefined;
  }
}

type SessionSnapshot = {
  knowledgeRoot: string;
  semanticRoot: string;
  objects: KarSession['objects'];
  texts: KarSession['texts'];
  nodeById: KarSession['nodeById'];
  graph: KarSession['graph'];
  projection: KarSession['projection'];
  indexes: KarSession['indexes'];
};

function snapshotSession(value: unknown): SessionSnapshot | null {
  if (!isPlainObject(value)) return null;
  const image = readOwn(value, 'image');
  const roots = readOwn(value, 'roots');
  const objects = readOwn(value, 'objects');
  const texts = readOwn(value, 'texts');
  const nodeById = readOwn(value, 'nodeById');
  const graph = readOwn(value, 'graph');
  const projection = readOwn(value, 'projection');
  const indexes = readOwn(value, 'indexes');
  if (!isPlainObject(image) || !isPlainObject(roots)) return null;
  const knowledgeRoot = readOwn(image, 'knowledgeRoot');
  const semanticRoot = readOwn(roots, 'semanticRoot');
  if (typeof knowledgeRoot !== 'string' || typeof semanticRoot !== 'string')
    return null;
  if (!isRealMap(objects) || !isRealMap(texts) || !isRealMap(nodeById))
    return null;
  if (
    !isPlainObject(graph) ||
    !isPlainObject(projection) ||
    !isPlainObject(indexes)
  )
    return null;
  return {
    knowledgeRoot,
    semanticRoot,
    objects: objects as KarSession['objects'],
    texts: texts as KarSession['texts'],
    nodeById: nodeById as KarSession['nodeById'],
    graph: graph as KarSession['graph'],
    projection: projection as KarSession['projection'],
    indexes: indexes as KarSession['indexes'],
  };
}

/**
 * Deterministic explanation. No model.
 * Applicability and necessity are filled only when the session and plan
 * recompute the same certificate. Missing inputs stay null.
 */
export function explainKarResult(
  session: KarSession,
  result: KarEvaluation | KarResult
): KarExplanation {
  // Session shape is validated once, up front (own enumerable reads, real Map
  // slots), and the same snapshot is reused so the session is never re-read.
  const sessionSnapshot = snapshotSession(session);
  if (!sessionSnapshot) {
    throw new TypeError('explainKarResult requires a valid KAR session.');
  }
  return buildExplanation(sessionSnapshot, result);
}

/** Explain a certificate without inventing image or graph facts. */
export function explainKarCertificate(
  result: KarEvaluation | KarResult
): KarExplanation {
  return buildExplanation(null, result);
}

function buildExplanation(
  session: SessionSnapshot | null,
  result: KarEvaluation | KarResult
): KarExplanation {
  if (!isPlainObject(result)) {
    throw new Error(
      'explainKarResult requires a KAR evaluation or certificate.'
    );
  }

  let rawCertificate: unknown;
  let rawPlan: unknown;
  let rawProposition: unknown;
  let hasSelectedEvidence = false;
  let rawSelectedEvidence: unknown;

  const resultRecord = result as Record<string, unknown>;
  let ownKeys: (string | symbol)[];
  try {
    ownKeys = Reflect.ownKeys(resultRecord);
  } catch {
    throw new Error(
      'explainKarResult requires a KAR evaluation or certificate.'
    );
  }
  let precomputedCertKeys: (string | symbol)[] | undefined;
  if (ownKeys.includes('certificate')) {
    const evalDescriptors = collectOwnEnumerableDescriptors(
      resultRecord,
      EVALUATION_KEYS,
      ownKeys
    );
    const certDesc = evalDescriptors?.get('certificate');
    if (!evalDescriptors || !certDesc) {
      throw new Error(
        'explainKarResult requires a KAR evaluation or certificate.'
      );
    }
    const certRead = readDescriptorValue(resultRecord, certDesc);
    if (!certRead.ok) {
      throw new Error(
        'explainKarResult requires a KAR evaluation or certificate.'
      );
    }
    rawCertificate = certRead.value;
    const planDesc = evalDescriptors.get('plan');
    if (planDesc) {
      const planRead = readDescriptorValue(resultRecord, planDesc);
      if (!planRead.ok) {
        throw new Error(
          'explainKarResult requires a KAR evaluation or certificate.'
        );
      }
      rawPlan = planRead.value;
    }
    const propDesc = evalDescriptors.get('proposition');
    if (propDesc) {
      const propRead = readDescriptorValue(resultRecord, propDesc);
      if (!propRead.ok) {
        throw new Error(
          'explainKarResult requires a KAR evaluation or certificate.'
        );
      }
      rawProposition = propRead.value;
    }
    const selDesc = evalDescriptors.get('selectedEvidence');
    hasSelectedEvidence = selDesc !== undefined;
    if (selDesc) {
      const selRead = readDescriptorValue(resultRecord, selDesc);
      if (!selRead.ok) {
        throw new Error(
          'explainKarResult requires a KAR evaluation or certificate.'
        );
      }
      rawSelectedEvidence = selRead.value;
    }
  } else {
    rawCertificate = resultRecord;
    precomputedCertKeys = ownKeys;
  }

  const certificate = snapshotCertificate(rawCertificate, precomputedCertKeys);
  if (!certificate) {
    throw new Error(
      'explainKarResult requires a KAR evaluation or certificate.'
    );
  }

  let providedSelectedEvidence: KarSelectedEvidence[] | null = null;
  if (hasSelectedEvidence && rawSelectedEvidence !== undefined) {
    providedSelectedEvidence = snapshotSelectedEvidence(rawSelectedEvidence);
    if (!providedSelectedEvidence) {
      throw new Error(
        'explainKarResult requires valid selectedEvidence entries.'
      );
    }
  }

  let plan: Plan | null = null;
  if (rawPlan !== undefined && rawPlan !== null) {
    const snapshottedPlan = snapshotRawPlan(rawPlan);
    if (snapshottedPlan !== null) {
      try {
        plan = validatePlan(snapshottedPlan);
      } catch {
        plan = null;
      }
    }
  }
  const proposition =
    typeof rawProposition === 'string' ? rawProposition : null;
  const usableSession = session;
  const sessionMatches = Boolean(
    usableSession &&
    usableSession.knowledgeRoot === certificate.roots.knowledgeRoot &&
    usableSession.semanticRoot === certificate.roots.semanticRoot
  );
  let safeTexts: Map<string, string> | null = null;
  if (sessionMatches && usableSession) {
    try {
      safeTexts = new Map<string, string>();
      for (const [k, v] of reflectApply(
        mapPrototypeEntries,
        usableSession.texts,
        []
      ) as Iterable<[unknown, unknown]>) {
        safeTexts.set(k as string, v as string);
      }
    } catch {
      safeTexts = null;
    }
  }
  const selected = new Set(certificate.evidenceIds);
  const choiceById = new Map(
    certificate.choices.map((choice) => [choice.evidenceId, choice])
  );
  const admissions =
    sessionMatches && usableSession && plan && proposition !== null
      ? admissionsFor(
          usableSession,
          plan,
          proposition,
          certificate,
          safeTexts ?? new Map()
        )
      : null;

  const evidence: KarExplanationEvidence[] = [];
  const seen = new Map<Frontier, Set<string>>();
  const witnesses = [...certificate.witnesses].sort(witnessOrder);
  for (const witness of witnesses) {
    let seenForFrontier = seen.get(witness.frontier);
    if (!seenForFrontier) {
      seenForFrontier = new Set<string>();
      seen.set(witness.frontier, seenForFrontier);
    }
    if (seenForFrontier.has(witness.evidenceId)) continue;
    seenForFrontier.add(witness.evidenceId);
    const requirements = admissions
      ? uniqueRequirements(admissions, witness.evidenceId, witness.frontier)
      : [];
    const applicable = admissions
      ? applicableEvidence(admissions, witness.evidenceId, witness.frontier)
      : null;
    let necessary: boolean | null = null;
    if (selected.has(witness.evidenceId) && plan && admissions) {
      try {
        necessary = !coversPlan(
          plan,
          admissions,
          safeTexts ?? new Map(),
          certificate.evidenceIds.filter((id) => id !== witness.evidenceId)
        );
      } catch {
        necessary = null;
      }
    }
    const relations = witness.path
      .filter(
        (step) =>
          hasOwnField(step, 'relation') &&
          typeof step.relation === 'string' &&
          step.relation.length > 0
      )
      .map((step) => step.relation!);
    evidence.push({
      evidenceId: witness.evidenceId,
      frontier: witness.frontier,
      selected: selected.has(witness.evidenceId),
      anchorId: witness.anchorId,
      path: witness.path.map((step) => ({ ...step })),
      relations,
      applicable,
      requirements,
      necessaryForSelectedSet:
        certificate.status === 'SATISFIED' ? necessary : null,
      reason: evidenceReason(
        certificate.status,
        selected.has(witness.evidenceId),
        necessary,
        requirements
      ),
    });
  }

  const abstention =
    certificate.status === 'SATISFIED'
      ? null
      : {
          status: certificate.status,
          reason: abstentionReason(certificate),
        };
  const bound =
    certificate.status === 'CLOSURE_BOUND_EXCEEDED' ||
    certificate.status === 'SEARCH_BOUND_EXCEEDED'
      ? { code: certificate.status, reason: abstentionReason(certificate) }
      : null;

  const explanation: KarExplanation = {
    status: certificate.status,
    anchor: {
      mode: plan?.anchor.mode ?? null,
      procedure:
        plan?.anchor.mode === 'recompute' ? plan.anchor.procedure : null,
      witness:
        plan?.anchor.mode === 'supplied'
          ? plan.anchor.witness.map((row) => ({
              nodeId: row.nodeId,
              ...(hasOwnField(row, 'queryTerm') && row.queryTerm !== undefined
                ? { queryTerm: row.queryTerm }
                : {}),
            }))
          : null,
      anchorRoot: certificate.roots.anchorRoot,
    },
    grounding: groundingLine(plan),
    frontiers: cloneFrontiers(certificate.frontiers),
    selectedEvidence:
      providedSelectedEvidence ??
      certificate.evidenceIds.map((id) => {
        const object =
          sessionMatches && usableSession
            ? mapGet(usableSession.objects as Map<unknown, unknown>, id)
            : undefined;
        const row: KarSelectedEvidence = {
          id,
          frontiers: [...(choiceById.get(id)?.frontiers ?? [])],
        };
        // Session objects are display data: read each field once, validate its
        // type, and omit anything malformed instead of throwing or polluting.
        if (isPlainObject(object)) {
          const textOwn = optionalEnumerableOwn(object, 'text');
          if (textOwn.ok && typeof textOwn.value === 'string')
            defineOwnValue(row, 'text', textOwn.value);
          const sourceOwn = optionalEnumerableOwn(object, 'source');
          if (sourceOwn.ok && typeof sourceOwn.value === 'string')
            defineOwnValue(row, 'source', sourceOwn.value);
          const metadataOwn = optionalEnumerableOwn(object, 'metadata');
          if (metadataOwn.ok && metadataOwn.value !== undefined) {
            const metadata = cloneMetadata(metadataOwn.value);
            if (metadata) defineOwnValue(row, 'metadata', metadata);
          }
        }
        return row;
      }),
    evidence,
    coverage: cloneCoverage(certificate.decision.coverage),
    abstention,
    bound,
    roots: { ...certificate.roots },
    lines: [],
  };
  explanation.lines = renderKarExplanation(explanation).split('\n');
  return explanation;
}

export function renderKarExplanation(explanation: KarExplanation): string {
  if (!isPlainObject(explanation)) {
    throw new TypeError(
      'renderKarExplanation requires a KAR explanation object.'
    );
  }
  const statusOwn = optionalEnumerableOwn(explanation, 'status');
  if (!statusOwn.ok || !statusOwn.present || !isStatus(statusOwn.value)) {
    throw new TypeError('renderKarExplanation requires a valid own status.');
  }
  const status = statusOwn.value;
  const groundingOwn = optionalEnumerableOwn(explanation, 'grounding');
  if (
    !groundingOwn.ok ||
    (groundingOwn.value !== null &&
      groundingOwn.value !== undefined &&
      typeof groundingOwn.value !== 'string')
  ) {
    throw new TypeError(
      'renderKarExplanation requires a string or null grounding.'
    );
  }
  const grounding = groundingOwn.value as string | null | undefined;
  const anchorOwn = optionalEnumerableOwn(explanation, 'anchor');
  if (
    !anchorOwn.ok ||
    !anchorOwn.present ||
    !isStrictPlainObject(anchorOwn.value)
  ) {
    throw new TypeError('renderKarExplanation requires an own anchor object.');
  }
  const anchorRootOwn = optionalEnumerableOwn(anchorOwn.value, 'anchorRoot');
  if (
    !anchorRootOwn.ok ||
    (anchorRootOwn.value !== null &&
      anchorRootOwn.value !== undefined &&
      typeof anchorRootOwn.value !== 'string')
  ) {
    throw new TypeError(
      'renderKarExplanation requires a string or null anchorRoot.'
    );
  }
  const anchorRoot = anchorRootOwn.value as string | null | undefined;
  const rawFrontiersOwn = optionalEnumerableOwn(explanation, 'frontiers');
  if (
    !rawFrontiersOwn.ok ||
    !rawFrontiersOwn.present ||
    !isStrictPlainObject(rawFrontiersOwn.value)
  ) {
    throw new TypeError(
      'renderKarExplanation requires an own frontiers object.'
    );
  }
  const rawFrontiers = rawFrontiersOwn.value;
  const frontiers = {} as Record<Frontier, string[]>;
  for (const frontier of FRONTIERS) {
    const rawListOwn = optionalEnumerableOwn(rawFrontiers, frontier);
    if (!rawListOwn.ok) {
      throw new TypeError(
        `renderKarExplanation requires an enumerable own array for frontier ${frontier}.`
      );
    }
    if (!rawListOwn.present || rawListOwn.value === undefined) {
      defineOwnValue(frontiers, frontier, []);
    } else {
      const list = snapshotStringArray(rawListOwn.value);
      if (!list) {
        throw new TypeError(
          `renderKarExplanation requires a dense string array for frontier ${frontier}.`
        );
      }
      defineOwnValue(frontiers, frontier, list);
    }
  }
  const rawEvidenceOwn = optionalEnumerableOwn(explanation, 'evidence');
  const rawEvidence =
    rawEvidenceOwn.ok && rawEvidenceOwn.present
      ? snapshotDenseArray(rawEvidenceOwn.value)
      : null;
  if (!rawEvidence) {
    throw new TypeError(
      'renderKarExplanation requires a dense evidence array.'
    );
  }
  const evidenceRows: {
    selected: boolean;
    evidenceId: string;
    frontier: Frontier;
    anchorId: string | null;
    relations: string[];
    applicable: boolean | null;
    requirements: string[];
    necessaryForSelectedSet: boolean | null;
    reason: string;
  }[] = [];
  for (const item of rawEvidence) {
    if (!isPlainObject(item)) {
      throw new TypeError(
        'renderKarExplanation requires plain evidence entries.'
      );
    }
    const selectedOwn = optionalEnumerableOwn(item, 'selected');
    const evidenceIdOwn = optionalEnumerableOwn(item, 'evidenceId');
    const frontierOwn = optionalEnumerableOwn(item, 'frontier');
    const anchorIdOwn = optionalEnumerableOwn(item, 'anchorId');
    const relationsOwn = optionalEnumerableOwn(item, 'relations');
    const applicableOwn = optionalEnumerableOwn(item, 'applicable');
    const requirementsOwn = optionalEnumerableOwn(item, 'requirements');
    const necessaryOwn = optionalEnumerableOwn(item, 'necessaryForSelectedSet');
    const reasonOwn = optionalEnumerableOwn(item, 'reason');
    const relations =
      relationsOwn.ok && relationsOwn.present
        ? snapshotStringArray(relationsOwn.value)
        : null;
    const requirements =
      requirementsOwn.ok && requirementsOwn.present
        ? snapshotStringArray(requirementsOwn.value)
        : null;
    if (
      !selectedOwn.ok ||
      typeof selectedOwn.value !== 'boolean' ||
      !evidenceIdOwn.ok ||
      typeof evidenceIdOwn.value !== 'string' ||
      !frontierOwn.ok ||
      !isFrontier(frontierOwn.value) ||
      !anchorIdOwn.ok ||
      (anchorIdOwn.value !== null && typeof anchorIdOwn.value !== 'string') ||
      !relations ||
      !applicableOwn.ok ||
      (applicableOwn.value !== null &&
        typeof applicableOwn.value !== 'boolean') ||
      !requirements ||
      !necessaryOwn.ok ||
      (necessaryOwn.value !== null &&
        typeof necessaryOwn.value !== 'boolean') ||
      !reasonOwn.ok ||
      typeof reasonOwn.value !== 'string'
    ) {
      throw new TypeError(
        'renderKarExplanation received a malformed evidence entry.'
      );
    }
    evidenceRows.push({
      selected: selectedOwn.value,
      evidenceId: evidenceIdOwn.value,
      frontier: frontierOwn.value,
      anchorId: anchorIdOwn.value,
      relations,
      applicable: applicableOwn.value,
      requirements,
      necessaryForSelectedSet: necessaryOwn.value,
      reason: reasonOwn.value,
    });
  }
  const rawAbstentionOwn = optionalEnumerableOwn(explanation, 'abstention');
  if (!rawAbstentionOwn.ok) {
    throw new TypeError(
      'renderKarExplanation requires a valid abstention object.'
    );
  }
  const rawAbstention = rawAbstentionOwn.value;
  let abstentionReasonText: string | null = null;
  if (rawAbstention !== null && rawAbstention !== undefined) {
    if (!isStrictPlainObject(rawAbstention)) {
      throw new TypeError(
        'renderKarExplanation requires a valid abstention object.'
      );
    }
    const rawReasonOwn = optionalEnumerableOwn(rawAbstention, 'reason');
    if (!rawReasonOwn.ok || typeof rawReasonOwn.value !== 'string') {
      throw new TypeError(
        'renderKarExplanation requires a valid abstention object.'
      );
    }
    abstentionReasonText = rawReasonOwn.value;
  }
  const rawRootsOwn = optionalEnumerableOwn(explanation, 'roots');
  if (!rawRootsOwn.ok) {
    throw new TypeError('renderKarExplanation requires a plain roots object.');
  }
  const rawRoots = rawRootsOwn.value;
  let roots: Record<(typeof ROOT_KEYS)[number], string> | null = null;
  if (rawRoots !== null && rawRoots !== undefined) {
    if (!isStrictPlainObject(rawRoots)) {
      throw new TypeError(
        'renderKarExplanation requires a plain roots object.'
      );
    }
    roots = {} as Record<(typeof ROOT_KEYS)[number], string>;
    for (const name of ROOT_KEYS) {
      const valueOwn = optionalEnumerableOwn(rawRoots, name);
      if (!valueOwn.ok || typeof valueOwn.value !== 'string') {
        throw new TypeError(
          `renderKarExplanation requires an own string root for ${name}.`
        );
      }
      defineOwnValue(roots, name, valueOwn.value);
    }
  }

  const lines: string[] = [];
  lines.push(`status ${status}`);
  if (grounding) lines.push(grounding);
  if (anchorRoot) lines.push(`anchor-root ${anchorRoot}`);
  for (const frontier of FRONTIERS) {
    lines.push(`frontier ${frontier} ${frontiers[frontier].join(',')}`);
  }
  for (const row of evidenceRows) {
    lines.push(
      [
        row.selected ? 'selected' : 'frontier-member',
        row.evidenceId,
        `frontier ${row.frontier}`,
        `anchor ${row.anchorId ?? 'lexical'}`,
        `relations ${row.relations.join(',') || 'none'}`,
        `applicable ${row.applicable === null ? 'unknown' : row.applicable}`,
        `requirements ${row.requirements.join(',') || 'none'}`,
        `necessary ${row.necessaryForSelectedSet === null ? 'unknown' : row.necessaryForSelectedSet}`,
        row.reason,
      ].join(' | ')
    );
  }
  if (abstentionReasonText !== null)
    lines.push(`abstention ${abstentionReasonText}`);
  if (roots) {
    for (const name of ROOT_KEYS) {
      lines.push(`root ${name} ${roots[name]}`);
    }
  }
  return lines.join('\n');
}

/** Human rendering of an evaluation for the CLI. */
export function renderKarEvaluation(evaluation: KarEvaluation): string {
  if (!isPlainObject(evaluation)) {
    throw new TypeError(
      'renderKarEvaluation requires a KAR evaluation object.'
    );
  }
  const status = readOwn(evaluation, 'status');
  if (!isStatus(status)) {
    throw new TypeError('renderKarEvaluation requires a valid own status.');
  }
  const selectedEvidence = snapshotSelectedEvidence(
    readOwn(evaluation, 'selectedEvidence')
  );
  if (!selectedEvidence) {
    throw new TypeError(
      'renderKarEvaluation requires a valid own selectedEvidence array.'
    );
  }
  const frontiers = snapshotFrontiersRecord(readOwn(evaluation, 'frontiers'));
  if (!frontiers) {
    throw new TypeError(
      'renderKarEvaluation requires a valid own frontiers record.'
    );
  }
  const certificate = readOwn(evaluation, 'certificate');
  if (!isPlainObject(certificate)) {
    throw new TypeError(
      'renderKarEvaluation requires an own certificate object.'
    );
  }
  const certRoots = readOwn(certificate, 'roots');
  if (!isPlainObject(certRoots)) {
    throw new TypeError(
      'renderKarEvaluation requires an own certificate.roots.karRoot string.'
    );
  }
  const karRoot = readOwn(certRoots, 'karRoot');
  if (typeof karRoot !== 'string') {
    throw new TypeError(
      'renderKarEvaluation requires an own certificate.roots.karRoot string.'
    );
  }
  const image = readOwn(evaluation, 'image');
  if (!isPlainObject(image)) {
    throw new TypeError('renderKarEvaluation requires an own image object.');
  }
  const stateRootOwn = optionalEnumerableOwn(image, 'stateRoot');
  if (
    !stateRootOwn.ok ||
    (stateRootOwn.value !== null &&
      stateRootOwn.value !== undefined &&
      typeof stateRootOwn.value !== 'string')
  ) {
    throw new TypeError(
      'renderKarEvaluation requires a string or null image.stateRoot.'
    );
  }
  const stateRoot = stateRootOwn.value as string | null | undefined;
  const knowledgeRoot = readOwn(image, 'knowledgeRoot');
  if (typeof knowledgeRoot !== 'string') {
    throw new TypeError(
      'renderKarEvaluation requires an own image.knowledgeRoot string.'
    );
  }

  const lines: string[] = [];
  lines.push('STATUS');
  lines.push(status);
  lines.push('');
  const byId = new Map(selectedEvidence.map((row) => [row.id, row]));
  for (const frontier of FRONTIERS) {
    lines.push(FRONTIER_LABEL[frontier]);
    const members = frontiers[frontier];
    if (members.length === 0) lines.push('(none)');
    for (const id of members) {
      const row = byId.get(id);
      const source =
        row && hasOwnField(row, 'source') && row.source
          ? `  ${row.source}`
          : '';
      const text =
        row && hasOwnField(row, 'text') && row.text ? `  ${row.text}` : '';
      lines.push(`${id}${source}${text}`);
    }
    lines.push('');
  }
  lines.push('SELECTED EVIDENCE');
  if (selectedEvidence.length === 0) lines.push('(none)');
  for (const row of selectedEvidence) {
    lines.push(`${row.id}  ${row.frontiers.join(',') || 'none'}`);
  }
  lines.push('');
  lines.push('KAR ROOT');
  lines.push(karRoot);
  lines.push('');
  lines.push('V5 STATE ROOT');
  lines.push(stateRoot ?? '(projection session)');
  lines.push('');
  lines.push('KAR KNOWLEDGE ROOT');
  lines.push(knowledgeRoot);
  return lines.join('\n');
}

function admissionsFor(
  session: SessionSnapshot,
  validated: Plan,
  proposition: string,
  certificate: KarResult,
  safeTexts: Map<string, string>
) {
  try {
    const recomputed = evaluateBound({
      prepared: {
        image: session.projection,
        knowledgeRoot: session.knowledgeRoot,
        texts: safeTexts,
      },
      graph: session.graph,
      indexes: session.indexes,
      imageInput: session.projection,
      graphInput: session.graph,
      query: proposition,
      planInput: validated,
      knowledgeRoot: session.knowledgeRoot,
      semanticRoot: session.semanticRoot,
    });
    if (canonicalize(recomputed) !== canonicalize(certificate)) return null;
    const nodeIds = new Set<string>();
    for (const key of reflectApply(
      mapPrototypeKeys,
      session.nodeById,
      []
    ) as Iterable<unknown>) {
      nodeIds.add(key as string);
    }
    const resolved = resolveAnchor(proposition, nodeIds, validated.anchor);
    if (resolved.rejected) return null;
    const closed = closeFrontiers(
      session.graph,
      validated,
      resolved.commitment.nodes,
      session.indexes
    );
    if (!closed.ok) return null;
    if (canonicalize(closed.witnesses) !== canonicalize(certificate.witnesses))
      return null;
    if (canonicalize(closed.frontiers) !== canonicalize(certificate.frontiers))
      return null;
    return closed.admissions;
  } catch {
    return null;
  }
}

function uniqueRequirements(
  admissions: readonly {
    evidenceId: string;
    frontier: Frontier;
    applicable: boolean;
    requirements: string[];
  }[],
  evidenceId: string,
  frontier: Frontier
): string[] {
  const found = new Set<string>();
  for (const admission of admissions) {
    if (
      admission.evidenceId !== evidenceId ||
      admission.frontier !== frontier ||
      !admission.applicable
    )
      continue;
    for (const requirement of admission.requirements) found.add(requirement);
  }
  return [...found].sort();
}

function applicableEvidence(
  admissions: readonly {
    evidenceId: string;
    frontier: Frontier;
    applicable: boolean;
  }[],
  evidenceId: string,
  frontier: Frontier
): boolean | null {
  const rows = admissions.filter(
    (admission) =>
      admission.evidenceId === evidenceId && admission.frontier === frontier
  );
  if (rows.length === 0) return null;
  return rows.some((admission) => admission.applicable);
}

function evidenceReason(
  status: Status,
  selected: boolean,
  necessary: boolean | null,
  requirements: string[]
): string {
  if (!selected) return 'left out of the selected set';
  if (status !== 'SATISFIED')
    return 'listed on a frontier while the decision did not select a set';
  if (necessary === null) return 'selected; necessity was not recomputed';
  if (necessary) {
    return requirements.length > 0
      ? `required for this set; contributes ${requirements.join(',')}`
      : 'required for this set';
  }
  return 'kept by the profile order; the floors still pass without it';
}

function groundingLine(plan: Plan | null): string | null {
  if (!plan) return null;
  if (plan.anchor.mode === 'supplied') {
    const witness = [...plan.anchor.witness]
      .map((row) => {
        const term = hasOwnField(row, 'queryTerm') ? row.queryTerm : undefined;
        return `${row.nodeId}${term ? `:${term}` : ''}`;
      })
      .sort()
      .join(',');
    return `grounding supplied ${witness}`;
  }
  return `grounding recompute ${plan.anchor.procedure}`;
}

function abstentionReason(certificate: KarResult): string {
  const status = certificate.status;
  if (status === 'UNSATISFIED_EVIDENCE_REQUIREMENTS') {
    const unmet = FRONTIERS.filter((frontier) => {
      const pair = certificate.decision.coverage[frontier];
      return pair.required > 0 && pair.covered < pair.required;
    });
    const populated = FRONTIERS.filter(
      (frontier) => certificate.frontiers[frontier].length > 0
    );
    const which = unmet.length > 0 ? unmet.join(',') : 'requirements';
    return `unsatisfied ${which}; returned evidence count ${certificate.evidenceIds.length}; populated frontiers ${populated.join(',') || 'none'}; no top-k fallback`;
  }
  if (status === 'GRAPH_NOT_BOUND')
    return 'the committed evidence graph is not bound to this knowledge image';
  if (status === 'ANCHOR_REJECTED')
    return 'the supplied anchor names a node outside the committed graph';
  if (status === 'CLOSURE_BOUND_EXCEEDED')
    return 'closure exceeded a plan resource bound and the frontiers were emptied';
  if (status === 'SEARCH_BOUND_EXCEEDED')
    return 'exact cover exceeded maxCoverVisits before a minimum set was proven; the selected set is empty';
  if (status === 'PLAN_INVALID') return 'the plan is not a valid KAR plan';
  if (status === 'GRAPH_INVALID')
    return 'the image or committed evidence graph is not valid';
  return status;
}

function witnessOrder(left: Witness, right: Witness): number {
  if (left.frontier !== right.frontier)
    return left.frontier < right.frontier ? -1 : 1;
  if (left.evidenceId !== right.evidenceId)
    return left.evidenceId < right.evidenceId ? -1 : 1;
  const a = left.anchorId ?? '';
  const b = right.anchorId ?? '';
  return a < b ? -1 : a > b ? 1 : 0;
}
