import { digest } from './canonicalize.js';
import { explainKarResult } from './explain.js';
import { createKarSession, evaluateKar, type KarSession } from './session.js';
import { KarError } from './types.js';
import {
  type Decision,
  type Frontier,
  type KarEvaluation,
  type KarResult,
  type KarSelectedEvidence,
  type Roots,
  type Status,
  type Witness,
} from './types.js';
import type { KarVerification } from './verify.js';
import { verifyKar } from './verify.js';
import { canonicalize } from './canonicalize.js';
import type { KarImageInput } from './v5.js';

/**
 * Packaging over a frozen kar-1-research-1 evaluation.
 * A dossier does not create a semantic root and does not change retrieval.
 */

export const KAR_DOSSIER_FORMAT = 'kar-evidence-dossier-1' as const;

export type KarDossierManifest = {
  format: typeof KAR_DOSSIER_FORMAT;
  queryDigest: string;
  image: {
    stateRoot: string | null;
    knowledgeRoot: string;
    objectRoot: string | null;
    commitDigest: string | null;
  };
  semanticRoot: string;
  planRoot: string;
  karRoot: string;
  resultDigest: string;
};

export type KarDossierFrontier = {
  frontier: Frontier;
  evidenceIds: string[];
  evidence: KarSelectedEvidence[];
};

export type KarDossier = {
  format: typeof KAR_DOSSIER_FORMAT;
  experimental: true;
  proposition: string;
  status: Status;
  statusStatement: string;
  support: KarDossierFrontier;
  opposition: KarDossierFrontier;
  qualification: KarDossierFrontier;
  temporal: KarDossierFrontier;
  authority: KarDossierFrontier;
  selectedEvidence: KarSelectedEvidence[];
  anchor: {
    mode: string | null;
    procedure: string | null;
    witness: { nodeId: string; queryTerm?: string }[] | null;
    anchorRoot: string | null;
  };
  witnesses: Witness[];
  coverage: Decision['coverage'] | null;
  roots: Roots & { stateRoot: string | null };
  whySelected: string[];
  certificate: KarResult;
  manifest: KarDossierManifest;
  evaluation: KarEvaluation;
};

export function karDossierStatusStatement(status: Status): string {
  if (status === 'SATISFIED') return 'Evidence requirements satisfied';
  if (status === 'UNSATISFIED_EVIDENCE_REQUIREMENTS') return 'Evidence requirements not satisfied';
  return `Evaluation did not decide evidence requirements: ${status}`;
}

/**
 * Build one dossier for one proposition.
 * Uses the frozen session, evaluation, explanation, and certificate only.
 */
export function createKarDossier(input: {
  image: KarImageInput;
  graph: unknown;
  plan: unknown;
  proposition: string;
}): KarDossier {
  const session = createKarSession({ image: input.image, graph: input.graph });
  const evaluation = evaluateKar(session, { proposition: input.proposition, plan: input.plan });
  return dossierFromEvaluation(session, evaluation);
}

export function renderKarDossier(dossier: KarDossier): string {
  const lines: string[] = [];
  lines.push('PROPOSITION');
  lines.push(dossier.proposition);
  lines.push('');
  lines.push('STATUS');
  lines.push(dossier.status);
  lines.push(dossier.statusStatement);
  lines.push('');
  lines.push('SELECTED EVIDENCE');
  pushEvidence(lines, dossier.selectedEvidence);
  lines.push('');
  lines.push('SUPPORT');
  pushEvidence(lines, dossier.support.evidence);
  lines.push('');
  lines.push('OPPOSITION');
  pushEvidence(lines, dossier.opposition.evidence);
  lines.push('');
  lines.push('QUALIFICATIONS');
  pushEvidence(lines, dossier.qualification.evidence);
  lines.push('');
  lines.push('TEMPORAL/APPLICABILITY');
  pushEvidence(lines, dossier.temporal.evidence);
  lines.push('');
  lines.push('AUTHORITY');
  pushEvidence(lines, dossier.authority.evidence);
  lines.push('');
  lines.push('WHY THESE ITEMS WERE SELECTED');
  if (dossier.whySelected.length === 0) lines.push('(none)');
  for (const reason of dossier.whySelected) lines.push(reason);
  lines.push('');
  lines.push('CERTIFICATE ROOTS');
  lines.push(`KnowledgeRoot ${dossier.roots.knowledgeRoot}`);
  lines.push(`SemanticRoot ${dossier.roots.semanticRoot}`);
  lines.push(`PlanRoot ${dossier.roots.planRoot}`);
  lines.push(`AnchorRoot ${dossier.roots.anchorRoot}`);
  lines.push(`FrontierRoot ${dossier.roots.frontierRoot}`);
  lines.push(`EvidenceSetRoot ${dossier.roots.evidenceSetRoot}`);
  lines.push(`DecisionRoot ${dossier.roots.decisionRoot}`);
  lines.push(`KARRoot ${dossier.roots.karRoot}`);
  lines.push(`QueryRoot ${dossier.roots.queryRoot}`);
  lines.push(`FrontierWitnessRoot ${dossier.roots.frontierWitnessRoot}`);
  if (dossier.roots.stateRoot) lines.push(`V5StateRoot ${dossier.roots.stateRoot}`);
  lines.push('');
  lines.push('HOW TO VERIFY');
  lines.push('Recompute the frozen KAR certificate from the Knowledge Image, the Committed Evidence Graph, the plan, and the proposition.');
  lines.push('knolo kar dossier verify <dossier-directory>');
  lines.push('A change to the certificate, manifest, selected evidence, or this rendering fails closed.');
  lines.push('');
  return lines.join('\n');
}

type DossierVerificationInput = {
  image: KarImageInput;
  graph: unknown;
  plan: unknown;
  proposition: string;
  manifest: unknown;
  certificate: unknown;
  evaluation?: unknown;
  evidenceMarkdown?: string;
};

type SnapshotField = { present: boolean; value: unknown };

class DossierInputError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'DossierInputError';
    this.code = code;
  }
}

const MAX_DOSSIER_DEPTH = 64;
const MAX_DOSSIER_NODES = 100_000;
const MAX_ARRAY_LENGTH = 0xffffffff;

function keySet<T extends object>(record: Record<keyof T, true>): ReadonlySet<string> {
  return new Set(Object.keys(record));
}

const DOSSIER_INPUT_KEYS = keySet<DossierVerificationInput>({
  image: true,
  graph: true,
  plan: true,
  proposition: true,
  manifest: true,
  certificate: true,
  evaluation: true,
  evidenceMarkdown: true,
} satisfies Record<keyof DossierVerificationInput, true>);

const DOSSIER_MANIFEST_KEYS = keySet<KarDossierManifest>({
  format: true,
  queryDigest: true,
  image: true,
  semanticRoot: true,
  planRoot: true,
  karRoot: true,
  resultDigest: true,
} satisfies Record<keyof KarDossierManifest, true>);

const DOSSIER_MANIFEST_IMAGE_KEYS = keySet<KarDossierManifest['image']>({
  stateRoot: true,
  knowledgeRoot: true,
  objectRoot: true,
  commitDigest: true,
} satisfies Record<keyof KarDossierManifest['image'], true>);

function rejectDossierInput(message: string): never {
  throw new DossierInputError('KAR_RESULT_INVALID', message);
}

function safeIsArray(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function isPlainDossierRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

function defineDossierValue(target: Record<string, unknown>, key: string, value: unknown): void {
  Object.defineProperty(target, key, { value, enumerable: true, writable: true, configurable: true });
}

// Captured at module load so caller-supplied getters are invoked without
// looking up Function.prototype.call (which a getter can override on itself).
const reflectApply: typeof Reflect.apply = Reflect.apply;

function defineDossierFields<T extends object>(target: T, fields: Record<string, unknown>): T {
  for (const key of Object.keys(fields)) defineDossierValue(target as unknown as Record<string, unknown>, key, fields[key]);
  return target;
}

const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype) as object;
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, Symbol.toStringTag)?.get;
const TYPED_ARRAY_BUFFER = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, 'buffer')?.get;
const TYPED_ARRAY_BYTE_OFFSET = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, 'byteOffset')?.get;
const TYPED_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, 'byteLength')?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength')?.get;
const UINT8_SET = Uint8Array.prototype.set;

function cloneRealUint8Array(value: unknown): Uint8Array | null {
  if (!value || typeof value !== 'object') return null;
  try {
    if ((TYPED_ARRAY_TO_STRING_TAG ? reflectApply(TYPED_ARRAY_TO_STRING_TAG, value, []) : undefined) !== 'Uint8Array') return null;
    const buffer = (TYPED_ARRAY_BUFFER ? reflectApply(TYPED_ARRAY_BUFFER, value, []) : undefined);
    const byteOffset = (TYPED_ARRAY_BYTE_OFFSET ? reflectApply(TYPED_ARRAY_BYTE_OFFSET, value, []) : undefined);
    const byteLength = (TYPED_ARRAY_BYTE_LENGTH ? reflectApply(TYPED_ARRAY_BYTE_LENGTH, value, []) : undefined);
    if (
      !(buffer instanceof ArrayBuffer)
      || typeof byteOffset !== 'number'
      || typeof byteLength !== 'number'
    ) {
      return null;
    }
    if (ARRAY_BUFFER_BYTE_LENGTH) reflectApply(ARRAY_BUFFER_BYTE_LENGTH, buffer, []);
    const copy = new Uint8Array(byteLength);
    reflectApply(UINT8_SET, copy, [new Uint8Array(buffer, byteOffset, byteLength)]);
    return copy;
  } catch {
    return null;
  }
}

function cloneRealArrayBuffer(value: unknown): ArrayBuffer | null {
  if (!value || typeof value !== 'object') return null;
  try {
    const byteLength = (ARRAY_BUFFER_BYTE_LENGTH ? reflectApply(ARRAY_BUFFER_BYTE_LENGTH, value, []) : undefined);
    if (typeof byteLength !== 'number') return null;
    const copy = new Uint8Array(byteLength);
    reflectApply(UINT8_SET, copy, [new Uint8Array(value as ArrayBuffer)]);
    return copy.buffer;
  } catch {
    return null;
  }
}

/**
 * Read one own property through its descriptor, so an accessor runs at most
 * once per snapshot and any exception thrown by a caller getter is normalized
 * into a DossierInputError.
 */
function readOwnDossierField(
  target: object,
  key: PropertyKey,
  descriptor?: PropertyDescriptor,
  requireEnumerable = false,
): SnapshotField {
  let desc = descriptor;
  if (desc === undefined) {
    try {
      desc = Object.getOwnPropertyDescriptor(target, key);
    } catch {
      rejectDossierInput('Property descriptor could not be read.');
    }
  }
  if (!desc) return { present: false, value: undefined };
  if (requireEnumerable && desc.enumerable !== true) return { present: false, value: undefined };
  if ('get' in desc || 'set' in desc) {
    try {
      return { present: true, value: desc.get ? reflectApply(desc.get, target, []) : undefined };
    } catch {
      rejectDossierInput('Property getter threw while reading dossier input.');
    }
  }
  return { present: true, value: desc.value };
}

type StrictSnapshotState = { seen: Set<object>; visited: number };

/**
 * Copy untrusted dossier JSON once into fresh plain data.
 *
 * Rejects undefined, -0, non-finite numbers, bigint, functions, symbols,
 * cycles, excessive nesting or DAG expansion, non-plain objects, symbol keys,
 * non-enumerable own keys, sparse arrays, arrays with extra own properties,
 * and unknown keys on the closed manifest objects. Inherited properties are
 * never read.
 */
function snapshotDossierJson(
  value: unknown,
  path: string,
  state: StrictSnapshotState,
  allowedKeys: ReadonlySet<string> | null,
  depth = 0,
): unknown {
  state.visited += 1;
  if (state.visited > MAX_DOSSIER_NODES) rejectDossierInput(path + ' exceeds maximum snapshot node budget.');
  if (allowedKeys !== null && (value === null || typeof value !== 'object')) {
    rejectDossierInput(path + ' must be a plain object.');
  }
  if (value === null) return null;
  if (value === undefined) rejectDossierInput(path + ' is undefined; use null or omit the field.');
  const type = typeof value;
  if (type === 'string' || type === 'boolean') return value;
  if (type === 'number') {
    const number = value as number;
    if (!Number.isFinite(number)) rejectDossierInput(path + ' is not a finite number.');
    if (Object.is(number, -0)) rejectDossierInput(path + ' is -0, which is not a JSON value.');
    return number;
  }
  if (type !== 'object') rejectDossierInput(path + ' is not a JSON value (' + type + ').');
  if (depth > MAX_DOSSIER_DEPTH) rejectDossierInput(path + ' exceeds maximum nesting depth.');
  const object = value as object;
  if (state.seen.has(object)) rejectDossierInput(path + ' is circular.');
  state.seen.add(object);
  try {
    if (safeIsArray(object)) {
      if (allowedKeys !== null) rejectDossierInput(path + ' must be a plain object.');
      return snapshotDossierArray(object, path, state, depth);
    }
    return snapshotDossierRecord(object, path, state, allowedKeys, depth);
  } finally {
    state.seen.delete(object);
  }
}

function snapshotDossierArray(array: unknown[], path: string, state: StrictSnapshotState, depth: number): unknown[] {
  const length = readOwnDossierField(array, 'length').value;
  if (typeof length !== 'number' || !Number.isSafeInteger(length) || length < 0 || Object.is(length, -0) || length > MAX_ARRAY_LENGTH) {
    rejectDossierInput(path + ' has an invalid array length.');
  }
  if (length > MAX_DOSSIER_NODES - state.visited) {
    rejectDossierInput(path + ' exceeds maximum snapshot node budget.');
  }
  let keys: (string | symbol)[];
  try {
    keys = Reflect.ownKeys(array);
  } catch {
    rejectDossierInput(path + ' could not be inspected.');
  }
  if (keys.length > MAX_DOSSIER_NODES - state.visited + 1) {
    rejectDossierInput(path + ' exceeds maximum snapshot node budget.');
  }
  const arrayDescriptors = new Map<number, PropertyDescriptor>();
  for (const key of keys) {
    if (typeof key === 'symbol') rejectDossierInput(path + ' has a symbol key.');
    if (key === 'length') continue;
    const index = Number(key);
    if (!Number.isInteger(index) || index < 0 || index >= length || String(index) !== key) {
      rejectDossierInput(path + ' has an extra array property ' + key + '.');
    }
    let descriptor: PropertyDescriptor | undefined;
    try {
      descriptor = Object.getOwnPropertyDescriptor(array, key);
    } catch {
      rejectDossierInput(path + '[' + key + '] descriptor could not be read.');
    }
    if (!descriptor || !descriptor.enumerable) rejectDossierInput(path + '[' + key + '] is not enumerable.');
    arrayDescriptors.set(index, descriptor);
  }
  if (arrayDescriptors.size !== length) {
    rejectDossierInput(path + ' is a sparse array.');
  }
  // Elements are appended one by one from captured descriptors; the array is never pre-sized from length.
  const out: unknown[] = [];
  for (let index = 0; index < length; index += 1) {
    const descriptor = arrayDescriptors.get(index);
    if (!descriptor) rejectDossierInput(path + '[' + index + '] is a sparse array hole.');
    const read = readOwnDossierField(array, String(index), descriptor);
    out.push(snapshotDossierJson(read.value, path + '[' + index + ']', state, null, depth + 1));
  }
  return out;
}

function snapshotDossierRecord(
  record: object,
  path: string,
  state: StrictSnapshotState,
  allowedKeys: ReadonlySet<string> | null,
  depth: number,
): Record<string, unknown> {
  if (!isPlainDossierRecord(record)) rejectDossierInput(path + ' must be a plain object.');
  let keys: (string | symbol)[];
  try {
    keys = Reflect.ownKeys(record);
  } catch {
    rejectDossierInput(path + ' could not be inspected.');
  }
  if (keys.length > MAX_DOSSIER_NODES - state.visited) {
    rejectDossierInput(path + ' exceeds maximum snapshot node budget.');
  }
  const descriptors: [string, PropertyDescriptor][] = [];
  for (const key of keys) {
    if (typeof key === 'symbol') rejectDossierInput(path + ' has a symbol key.');
    let descriptor: PropertyDescriptor | undefined;
    try {
      descriptor = Object.getOwnPropertyDescriptor(record, key);
    } catch {
      rejectDossierInput(path + '.' + key + ' descriptor could not be read.');
    }
    if (!descriptor) rejectDossierInput(path + '.' + key + ' descriptor is missing.');
    if (!descriptor.enumerable) rejectDossierInput(path + '.' + key + ' is not enumerable.');
    if (allowedKeys && !allowedKeys.has(key)) rejectDossierInput(path + '.' + key + ' is not a known key.');
    descriptors.push([key, descriptor]);
  }
  const out: Record<string, unknown> = {};
  for (const [key, descriptor] of descriptors) {
    const read = readOwnDossierField(record, key, descriptor);
    let nestedAllowed: ReadonlySet<string> | null = null;
    if (path === 'manifest' && key === 'image') nestedAllowed = DOSSIER_MANIFEST_IMAGE_KEYS;
    defineDossierValue(out, key, snapshotDossierJson(read.value, path + '.' + key, state, nestedAllowed, depth + 1));
  }
  return out;
}

/**
 * Copy graph and plan once, capturing every own descriptor before invoking any
 * getter, rejecting cycles and exponential DAGs, without changing which graph
 * or plan values the KAR validators accept.
 */
function snapshotDossierGraphValue(value: unknown, state: StrictSnapshotState, depth = 0): unknown {
  state.visited += 1;
  if (state.visited > MAX_DOSSIER_NODES) rejectDossierInput('graph/plan exceeds maximum snapshot node budget.');
  if (!value || typeof value !== 'object') return value;
  const u8 = cloneRealUint8Array(value);
  if (u8) return u8;
  const buf = cloneRealArrayBuffer(value);
  if (buf) return buf;
  if (depth > MAX_DOSSIER_DEPTH) rejectDossierInput('graph/plan exceeds maximum nesting depth.');
  const object = value as object;
  if (state.seen.has(object)) rejectDossierInput('graph/plan is circular.');
  state.seen.add(object);
  try {
    if (safeIsArray(object)) {
      const length = readOwnDossierField(object, 'length').value;
      if (typeof length !== 'number' || !Number.isSafeInteger(length) || length < 0 || Object.is(length, -0) || length > MAX_ARRAY_LENGTH) {
        rejectDossierInput('graph/plan array has an invalid length.');
      }
      if (length > MAX_DOSSIER_NODES - state.visited) {
        rejectDossierInput('graph/plan exceeds maximum snapshot node budget.');
      }
      let keys: (string | symbol)[];
      try {
        keys = Reflect.ownKeys(object);
      } catch {
        rejectDossierInput('graph/plan array could not be inspected.');
      }
      if (keys.length > MAX_DOSSIER_NODES - state.visited + 1) {
        rejectDossierInput('graph/plan exceeds maximum snapshot node budget.');
      }
      // Capture every own property descriptor in one pass before invoking any getter,
      // so a mutating getter on an earlier index cannot delete a later element and create a sparse hole.
      const captured: [PropertyKey, PropertyDescriptor][] = [];
      let ownIndexCount = 0;
      for (const key of keys) {
        if (key === 'length') continue;
        let descriptor: PropertyDescriptor | undefined;
        try {
          descriptor = Object.getOwnPropertyDescriptor(object, key);
        } catch {
          rejectDossierInput('graph/plan property descriptor could not be read.');
        }
        if (!descriptor) rejectDossierInput('graph/plan property descriptor is missing.');
        if (typeof key === 'string') {
          const index = Number(key);
          if (Number.isInteger(index) && index >= 0 && index < length && String(index) === key) {
            ownIndexCount += 1;
          }
        }
        captured.push([key, descriptor]);
      }
      if (ownIndexCount !== length) {
        rejectDossierInput('graph/plan contains a sparse array.');
      }
      const out: unknown[] = [];
      for (const [key, descriptor] of captured) {
        copyLenientDescriptor(object, out, key, descriptor, state, depth + 1);
      }
      out.length = length;
      return out;
    }
    let proto: unknown;
    let keys: (string | symbol)[];
    try {
      proto = Object.getPrototypeOf(object);
      keys = Reflect.ownKeys(object);
    } catch {
      rejectDossierInput('graph/plan object could not be inspected.');
    }
    if (proto !== Object.prototype && proto !== null) {
      rejectDossierInput('graph/plan contains a non-plain object.');
    }
    if (keys.length > MAX_DOSSIER_NODES - state.visited) {
      rejectDossierInput('graph/plan exceeds maximum snapshot node budget.');
    }
    const captured: [PropertyKey, PropertyDescriptor][] = [];
    for (const key of keys) {
      let descriptor: PropertyDescriptor | undefined;
      try {
        descriptor = Object.getOwnPropertyDescriptor(object, key);
      } catch {
        rejectDossierInput('graph/plan property descriptor could not be read.');
      }
      if (!descriptor) rejectDossierInput('graph/plan property descriptor is missing.');
      captured.push([key, descriptor]);
    }
    const out: Record<string, unknown> = proto === null ? Object.create(null) as Record<string, unknown> : {};
    for (const [key, descriptor] of captured) {
      copyLenientDescriptor(object, out, key, descriptor, state, depth + 1);
    }
    return out;
  } finally {
    state.seen.delete(object);
  }
}

function copyLenientDescriptor(
  source: object,
  target: object,
  key: PropertyKey,
  descriptor: PropertyDescriptor,
  state: StrictSnapshotState,
  depth: number,
): void {
  let value: unknown;
  if ('get' in descriptor || 'set' in descriptor) {
    try {
      value = descriptor.get ? reflectApply(descriptor.get, source, []) : undefined;
    } catch {
      rejectDossierInput('Property getter threw while reading graph/plan input.');
    }
  } else {
    value = descriptor.value;
  }
  Object.defineProperty(target, key, {
    value: snapshotDossierGraphValue(value, state, depth),
    enumerable: descriptor.enumerable === true,
    writable: true,
    configurable: true,
  });
}

/** Pin the image to a fresh copy of the bytes a mounted image would be remounted from. */
function snapshotDossierImage(image: unknown): Uint8Array | ArrayBuffer {
  const realU8 = cloneRealUint8Array(image);
  if (realU8) return realU8;
  const realBuf = cloneRealArrayBuffer(image);
  if (realBuf) return realBuf;
  if (image && typeof image === 'object') {
    const bytesField = readOwnDossierField(image, 'bytes', undefined, true);
    const mountedBytes = bytesField.present ? cloneRealUint8Array(bytesField.value) : null;
    if (mountedBytes) {
      const stateRoot = readOwnDossierField(image, 'stateRoot', undefined, true).value;
      const commitDigest = readOwnDossierField(image, 'commitDigest', undefined, true).value;
      const commit = readOwnDossierField(image, 'commit', undefined, true).value;
      const objects = readOwnDossierField(image, 'objects', undefined, true).value;
      if (
        typeof stateRoot === 'string'
        && typeof commitDigest === 'string'
        && commit !== undefined
        && safeIsArray(objects)
      ) {
        return mountedBytes;
      }
    }
  }
  throw new DossierInputError('KAR_IMAGE_REJECTED', 'KAR image input must be V5 bytes or a mounted V5 image.');
}

function snapshotDossierInput(input: unknown): DossierVerificationInput {
  if (!isPlainDossierRecord(input)) rejectDossierInput('Dossier verification input must be a plain object.');
  let keys: (string | symbol)[];
  try {
    keys = Reflect.ownKeys(input);
  } catch {
    rejectDossierInput('Dossier verification input could not be inspected.');
  }
  const descriptors: [string, PropertyDescriptor][] = [];
  for (const key of keys) {
    if (typeof key === 'symbol') rejectDossierInput('Dossier verification input has a symbol key.');
    if (!DOSSIER_INPUT_KEYS.has(key)) rejectDossierInput('Dossier verification input has an unknown key ' + key + '.');
    let descriptor: PropertyDescriptor | undefined;
    try {
      descriptor = Object.getOwnPropertyDescriptor(input, key);
    } catch {
      rejectDossierInput('Dossier verification input.' + key + ' descriptor could not be read.');
    }
    if (!descriptor || !descriptor.enumerable) {
      rejectDossierInput('Dossier verification input.' + key + ' is not enumerable.');
    }
    descriptors.push([key, descriptor]);
  }
  const fields = new Map<string, SnapshotField>();
  for (const [key, descriptor] of descriptors) {
    fields.set(key, readOwnDossierField(input, key, descriptor));
  }
  const field = (key: string): SnapshotField => fields.get(key) ?? { present: false, value: undefined };
  const proposition = field('proposition').value;
  if (typeof proposition !== 'string') {
    rejectDossierInput('Dossier verification input.proposition must be a string.');
  }
  const lenient: StrictSnapshotState = { seen: new Set(), visited: 0 };
  const strict: StrictSnapshotState = { seen: new Set(), visited: 0 };
  const snapshot = defineDossierFields(Object.create(null) as Record<string, unknown>, {
    image: snapshotDossierImage(field('image').value),
    graph: snapshotDossierGraphValue(field('graph').value, lenient, 0),
    plan: snapshotDossierGraphValue(field('plan').value, lenient, 0),
    proposition,
    manifest: snapshotDossierJson(field('manifest').value, 'manifest', strict, DOSSIER_MANIFEST_KEYS, 0),
    certificate: snapshotDossierJson(field('certificate').value, 'certificate', strict, null, 0),
  }) as DossierVerificationInput;
  const evaluation = field('evaluation');
  // An absent or undefined evaluation was never compared; null is compared.
  if (evaluation.present && evaluation.value !== undefined) {
    defineDossierValue(snapshot as unknown as Record<string, unknown>, 'evaluation', snapshotDossierJson(evaluation.value, 'evaluation', strict, null, 0));
  }
  const evidenceMarkdown = field('evidenceMarkdown');
  if (evidenceMarkdown.present && evidenceMarkdown.value !== undefined) {
    if (typeof evidenceMarkdown.value !== 'string') {
      rejectDossierInput('Dossier verification input.evidenceMarkdown must be a string.');
    }
    defineDossierValue(snapshot as unknown as Record<string, unknown>, 'evidenceMarkdown', evidenceMarkdown.value);
  }
  return snapshot;
}

function dossierFailure(error: unknown): KarVerification {
  try {
    if (error instanceof DossierInputError || error instanceof KarError) {
      const code = error.code;
      const message = error.message;
      if (typeof code === 'string' && typeof message === 'string') {
        return { ok: false, code, reason: message };
      }
    }
    if (error instanceof Error) {
      const message = error.message;
      if (typeof message === 'string') {
        return { ok: false, code: 'KAR_RESULT_INVALID', reason: message };
      }
    }
    return { ok: false, code: 'KAR_RESULT_INVALID', reason: 'Dossier verification failed.' };
  } catch {
    return { ok: false, code: 'KAR_RESULT_INVALID', reason: 'Dossier verification failed.' };
  }
}

/**
 * Recompute the dossier and compare committed fields.
 * Filesystem access stays in the caller.
 * The input, manifest, certificate, and evaluation are snapshotted once, and
 * every malformed input fails closed with { ok: false }.
 */
export function verifyKarDossier(input: DossierVerificationInput): KarVerification {
  try {
    return verifyDossierSnapshot(snapshotDossierInput(input));
  } catch (error) {
    return dossierFailure(error);
  }
}

function verifyDossierSnapshot(input: DossierVerificationInput): KarVerification {
  let verdict: KarVerification;
  try {
    verdict = verifyKar({
      image: input.image,
      graph: input.graph,
      proposition: input.proposition,
      plan: input.plan,
      result: input.certificate,
    });
  } catch (error) {
    return dossierFailure(error);
  }
  if (!verdict.ok) return verdict;
  let actual: KarDossier;
  try {
    actual = createKarDossier(input);
  } catch (error) {
    let code = 'KAR_RESULT_MISMATCH';
    let reason = 'Dossier recomputation failed.';
    try {
      if (error instanceof KarError || error instanceof DossierInputError) {
        const errCode = error.code;
        if (typeof errCode === 'string') code = errCode;
      }
      if (error instanceof Error) {
        const errMessage = error.message;
        if (typeof errMessage === 'string') reason = errMessage;
      }
    } catch {
      // keep defaults
    }
    return { ok: false, code, reason };
  }
  if (canonicalize(input.manifest) !== canonicalize(actual.manifest)) {
    return { ok: false, code: 'KAR_RESULT_MISMATCH', reason: 'dossier manifest mismatch', status: actual.status };
  }
  if (canonicalize(input.certificate) !== canonicalize(actual.certificate)) {
    return { ok: false, code: 'KAR_RESULT_MISMATCH', reason: 'dossier certificate mismatch', status: actual.status };
  }
  if (
    reflectApply(Object.prototype.hasOwnProperty, input, ['evaluation']) as boolean
    && input.evaluation !== undefined
    && canonicalize(input.evaluation) !== canonicalize(actual.evaluation)
  ) {
    return { ok: false, code: 'KAR_RESULT_MISMATCH', reason: 'dossier result mismatch', status: actual.status };
  }
  if (
    reflectApply(Object.prototype.hasOwnProperty, input, ['evidenceMarkdown']) as boolean
    && input.evidenceMarkdown !== undefined
    && input.evidenceMarkdown !== renderKarDossier(actual)
  ) {
    return { ok: false, code: 'KAR_RESULT_MISMATCH', reason: 'dossier rendering mismatch', status: actual.status };
  }
  return { ok: true, code: 'VERIFIED', reason: '', status: actual.status };
}

function dossierFromEvaluation(session: KarSession, evaluation: KarEvaluation): KarDossier {
  const explanation = explainKarResult(session, evaluation);
  const byId = new Map(evaluation.selectedEvidence.map((row) => [row.id, row]));
  const whySelected = explanation.evidence
    .filter((row) => row.selected)
    .map((row) => `${row.evidenceId} ${row.frontier} ${row.reason}`);
  const manifest: KarDossierManifest = {
    format: KAR_DOSSIER_FORMAT,
    queryDigest: digest(evaluation.proposition),
    image: {
      stateRoot: evaluation.image.stateRoot,
      knowledgeRoot: evaluation.image.knowledgeRoot,
      objectRoot: evaluation.image.objectRoot,
      commitDigest: evaluation.image.commitDigest,
    },
    semanticRoot: evaluation.certificate.roots.semanticRoot,
    planRoot: evaluation.certificate.roots.planRoot,
    karRoot: evaluation.certificate.roots.karRoot,
    resultDigest: digest(evaluation.certificate),
  };
  return {
    format: KAR_DOSSIER_FORMAT,
    experimental: true,
    proposition: evaluation.proposition,
    status: evaluation.status,
    statusStatement: karDossierStatusStatement(evaluation.status),
    support: frontierSection('F_S', evaluation, byId, session),
    opposition: frontierSection('F_O', evaluation, byId, session),
    qualification: frontierSection('F_Q', evaluation, byId, session),
    temporal: frontierSection('F_T', evaluation, byId, session),
    authority: frontierSection('F_A', evaluation, byId, session),
    selectedEvidence: evaluation.selectedEvidence,
    anchor: explanation.anchor,
    witnesses: evaluation.witnesses,
    coverage: evaluation.certificate.decision.coverage,
    roots: { ...evaluation.certificate.roots, stateRoot: evaluation.image.stateRoot },
    whySelected,
    certificate: evaluation.certificate,
    manifest,
    evaluation,
  };
}

function frontierSection(
  frontier: Frontier,
  evaluation: KarEvaluation,
  byId: Map<string, KarSelectedEvidence>,
  session: KarSession,
): KarDossierFrontier {
  const evidenceIds = evaluation.frontiers[frontier];
  const evidence = evidenceIds.map((id) => byId.get(id) ?? evidenceRow(session, id, [frontier]));
  return { frontier, evidenceIds, evidence };
}

function evidenceRow(session: KarSession, id: string, frontiers: Frontier[]): KarSelectedEvidence {
  const object = session.objects.get(id);
  const row: KarSelectedEvidence = { id, frontiers };
  const text = object?.text ?? session.texts.get(id);
  if (text !== undefined) row.text = text;
  if (object?.source !== undefined) row.source = object.source;
  if (object?.metadata !== undefined) row.metadata = object.metadata;
  return row;
}

function pushEvidence(lines: string[], rows: readonly KarSelectedEvidence[]): void {
  if (rows.length === 0) {
    lines.push('(none)');
    return;
  }
  for (const row of rows) {
    const source = row.source ? `  source ${row.source}` : '';
    const frontiers = row.frontiers.length > 0 ? `  frontiers ${row.frontiers.join(',')}` : '';
    lines.push(`${row.id}${source}${frontiers}`);
    if (row.text !== undefined) lines.push(row.text);
  }
}
