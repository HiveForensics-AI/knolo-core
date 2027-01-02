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
import { hasBuiltInSlot } from '../../utils/builtin_slots.js';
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

function safeStatusText(status: unknown): string {
  if (typeof status === 'string') return status;
  if (typeof status === 'symbol') {
    try {
      return Symbol.prototype.toString.call(status);
    } catch {
      return 'Symbol()';
    }
  }
  if (
    status === null ||
    status === undefined ||
    typeof status === 'number' ||
    typeof status === 'boolean' ||
    typeof status === 'bigint'
  ) {
    return String(status);
  }
  return 'unknown';
}

export function karDossierStatusStatement(status: Status): string {
  if (status === 'SATISFIED') return 'Evidence requirements satisfied';
  if (status === 'UNSATISFIED_EVIDENCE_REQUIREMENTS')
    return 'Evidence requirements not satisfied';
  return `Evaluation did not decide evidence requirements: ${safeStatusText(status)}`;
}

/**
 * Build one dossier for one proposition.
 * Uses the frozen session, evaluation, explanation, and certificate only.
 */
function createDossierFromSnapshot(input: {
  image: KarImageInput;
  graph: unknown;
  plan: unknown;
  proposition: string;
}): KarDossier {
  const session = createKarSession({ image: input.image, graph: input.graph });
  const evaluation = evaluateKar(session, {
    proposition: input.proposition,
    plan: input.plan,
  });
  return dossierFromEvaluation(session, evaluation);
}

export function createKarDossier(input: {
  image: KarImageInput;
  graph: unknown;
  plan: unknown;
  proposition: string;
}): KarDossier {
  if (!isPlainDossierRecord(input)) {
    throw new KarError(
      'KAR_RESULT_INVALID',
      'Dossier creation input must be a plain object.'
    );
  }
  const budget: SnapshotBudget = {
    visited: 0,
    descriptors: 0,
    textChars: 0,
    cache: new Map(),
  };
  const createKeys = ['image', 'graph', 'plan', 'proposition'] as const;
  const createErrorCode = (key: (typeof createKeys)[number]): string =>
    key === 'image'
      ? 'KAR_IMAGE_REJECTED'
      : key === 'graph'
        ? 'KAR_GRAPH_INVALID'
        : key === 'plan'
          ? 'KAR_PLAN_INVALID'
          : 'KAR_RESULT_INVALID';
  budget.descriptors += createKeys.length;
  const topDescriptors = new Map<
    (typeof createKeys)[number],
    PropertyDescriptor | undefined
  >();
  for (const key of createKeys) {
    try {
      topDescriptors.set(key, Object.getOwnPropertyDescriptor(input, key));
    } catch {
      throw new KarError(
        createErrorCode(key),
        `Dossier creation input.${key} descriptor could not be read.`
      );
    }
  }
  const readTop = (key: (typeof createKeys)[number]): unknown => {
    const desc = topDescriptors.get(key);
    return desc !== undefined
      ? readOwnDossierField(input, key, desc, true).value
      : undefined;
  };
  let rawImage: unknown;
  let snapshottedImage: Uint8Array | ArrayBuffer;
  try {
    rawImage = readTop('image');
    snapshottedImage = snapshotDossierImage(rawImage, budget);
  } catch (error) {
    if (error instanceof DossierInputError) {
      throw new KarError('KAR_IMAGE_REJECTED', error.message);
    }
    throw new KarError(
      'KAR_IMAGE_REJECTED',
      'KAR image input must be V5 bytes or a mounted V5 image.'
    );
  }
  const initialSeen = new Set<object>([input]);
  if (rawImage && typeof rawImage === 'object') {
    initialSeen.add(rawImage);
  }
  const state: StrictSnapshotState = { seen: initialSeen, budget };
  let snapshottedGraph: unknown;
  try {
    const rawGraph = readTop('graph');
    snapshottedGraph = snapshotDossierGraphValue(rawGraph, state, 0);
  } catch (error) {
    if (error instanceof DossierInputError) {
      throw new KarError('KAR_GRAPH_INVALID', error.message);
    }
    throw new KarError('KAR_GRAPH_INVALID', 'KAR graph is not a valid graph.');
  }
  let snapshottedPlan: unknown;
  try {
    const rawPlan = readTop('plan');
    snapshottedPlan = snapshotDossierGraphValue(rawPlan, state, 0);
  } catch (error) {
    if (error instanceof DossierInputError) {
      throw new KarError('KAR_PLAN_INVALID', error.message);
    }
    throw new KarError('KAR_PLAN_INVALID', 'KAR plan is not a valid plan.');
  }
  let proposition: string;
  try {
    const rawProposition = readTop('proposition');
    if (typeof rawProposition !== 'string') {
      throw new KarError(
        'KAR_RESULT_INVALID',
        'Dossier creation input.proposition must be a string.'
      );
    }
    chargeText(rawProposition, 'proposition', budget);
    proposition = rawProposition;
  } catch (error) {
    if (error instanceof KarError) throw error;
    if (error instanceof DossierInputError) {
      throw new KarError(error.code, error.message);
    }
    throw new KarError(
      'KAR_RESULT_INVALID',
      'Dossier creation input.proposition could not be read.'
    );
  }
  return createDossierFromSnapshot({
    image: snapshottedImage,
    graph: snapshottedGraph,
    plan: snapshottedPlan,
    proposition,
  });
}

export function renderKarDossier(dossier: KarDossier): string {
  if (!isPlainDossierRecord(dossier)) {
    throw new KarError(
      'KAR_RESULT_INVALID',
      'KAR dossier to render must be a plain object.'
    );
  }
  const hasOwnProp = (obj: object, key: string | number): boolean =>
    objectHasOwnProperty.call(obj, key);
  const record = dossier as unknown as Record<string, unknown>;
  const reqStr = (obj: Record<string, unknown>, key: string): string => {
    if (!hasOwnProp(obj, key) || typeof obj[key] !== 'string') {
      throw new KarError(
        'KAR_RESULT_INVALID',
        `KAR dossier field "${key}" must be a string.`
      );
    }
    return obj[key] as string;
  };
  const reqArray = (obj: Record<string, unknown>, key: string): unknown[] => {
    if (!hasOwnProp(obj, key) || !Array.isArray(obj[key])) {
      throw new KarError(
        'KAR_RESULT_INVALID',
        `KAR dossier field "${key}" must be an array.`
      );
    }
    const arr = obj[key] as unknown[];
    for (let i = 0; i < arr.length; i += 1) {
      if (!hasOwnProp(arr, i)) {
        throw new KarError(
          'KAR_RESULT_INVALID',
          `KAR dossier array "${key}" must not be sparse.`
        );
      }
    }
    return arr;
  };
  const reqFrontierEvidence = (key: string): KarSelectedEvidence[] => {
    if (!hasOwnProp(record, key) || !isPlainDossierRecord(record[key])) {
      throw new KarError(
        'KAR_RESULT_INVALID',
        `KAR dossier frontier "${key}" must be a plain object.`
      );
    }
    return reqArray(
      record[key] as Record<string, unknown>,
      'evidence'
    ) as KarSelectedEvidence[];
  };
  reqStr(record, 'proposition');
  reqStr(record, 'status');
  reqStr(record, 'statusStatement');
  reqArray(record, 'selectedEvidence');
  reqFrontierEvidence('support');
  reqFrontierEvidence('opposition');
  reqFrontierEvidence('qualification');
  reqFrontierEvidence('temporal');
  reqFrontierEvidence('authority');
  const whySelected = reqArray(record, 'whySelected');
  for (const reason of whySelected) {
    if (typeof reason !== 'string') {
      throw new KarError(
        'KAR_RESULT_INVALID',
        'KAR dossier whySelected entries must be strings.'
      );
    }
  }
  if (!hasOwnProp(record, 'roots') || !isPlainDossierRecord(record.roots)) {
    throw new KarError(
      'KAR_RESULT_INVALID',
      'KAR dossier roots must be a plain object.'
    );
  }
  const rootsRec = record.roots as Record<string, unknown>;
  for (const rootKey of [
    'knowledgeRoot',
    'semanticRoot',
    'planRoot',
    'anchorRoot',
    'frontierRoot',
    'evidenceSetRoot',
    'decisionRoot',
    'karRoot',
    'queryRoot',
    'frontierWitnessRoot',
  ]) {
    reqStr(rootsRec, rootKey);
  }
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
  if (dossier.roots.stateRoot)
    lines.push(`V5StateRoot ${dossier.roots.stateRoot}`);
  lines.push('');
  lines.push('HOW TO VERIFY');
  lines.push(
    'Recompute the frozen KAR certificate from the Knowledge Image, the Committed Evidence Graph, the plan, and the proposition.'
  );
  lines.push('knolo kar dossier verify <dossier-directory>');
  lines.push(
    'A change to the certificate, manifest, selected evidence, or this rendering fails closed.'
  );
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
const MAX_DOSSIER_DESCRIPTORS = 100_000;
const MAX_DOSSIER_IMAGE_BYTES = 64 * 1024 * 1024;
const MAX_DOSSIER_TEXT_CHARS = 16 * 1024 * 1024;
const MAX_ARRAY_LENGTH = 0xffffffff;

const ALLOWED_KAR_FAILURE_CODES: ReadonlySet<string> = new Set([
  'KAR_ANCHOR_REJECTED',
  'KAR_CLOSURE_BOUND_EXCEEDED',
  'KAR_GRAPH_INVALID',
  'KAR_GRAPH_NOT_BOUND',
  'KAR_IMAGE_REJECTED',
  'KAR_PLAN_INVALID',
  'KAR_RESULT_INVALID',
  'KAR_RESULT_MISMATCH',
  'KAR_SEARCH_BOUND_EXCEEDED',
  'KAR_SIDECAR_INVALID',
]);

function keySet<T extends object>(
  record: Record<keyof T, true>
): ReadonlySet<string> {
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

// Captured at module load so caller-supplied getters and prototype mutations
// cannot hijack invocation or own-property checks.
const reflectApply: typeof Reflect.apply = Reflect.apply;
const objectHasOwnProperty = Object.prototype.hasOwnProperty;
const objectToString = Object.prototype.toString;
const functionToString = Function.prototype.toString;
const WEAK_LOOKUP_SENTINEL = Object.create(null) as object;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const URL_HREF_GET =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const URL_SEARCH_PARAMS_HAS =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;
const BLOB_SIZE_GET =
  typeof Blob === 'function'
    ? Object.getOwnPropertyDescriptor(Blob.prototype, 'size')?.get
    : undefined;
const ABORT_SIGNAL_ABORTED_GET =
  typeof AbortSignal === 'function'
    ? Object.getOwnPropertyDescriptor(AbortSignal.prototype, 'aborted')?.get
    : undefined;
const TEXT_ENCODER_ENCODING_GET =
  typeof TextEncoder === 'function'
    ? Object.getOwnPropertyDescriptor(TextEncoder.prototype, 'encoding')?.get
    : undefined;
const TEXT_DECODER_ENCODING_GET =
  typeof TextDecoder === 'function'
    ? Object.getOwnPropertyDescriptor(TextDecoder.prototype, 'encoding')?.get
    : undefined;
const WELL_KNOWN_SYMBOLS: ReadonlySet<symbol> = new Set(
  Object.getOwnPropertyNames(Symbol)
    .map((key) => (Symbol as unknown as Record<string, unknown>)[key])
    .filter((value): value is symbol => typeof value === 'symbol')
);
const DOM_EXCEPTION_GETTER: (() => unknown) | undefined = (() => {
  if (typeof DOMException !== 'function' || !DOMException.prototype) {
    return undefined;
  }
  for (const prop of ['name', 'message', 'code'] as const) {
    const getter = Object.getOwnPropertyDescriptor(
      DOMException.prototype,
      prop
    )?.get;
    if (typeof getter !== 'function') continue;
    try {
      let threwPlain = false;
      try {
        reflectApply(getter, {}, []);
      } catch {
        threwPlain = true;
      }
      if (!threwPlain) continue;

      let threwFake = false;
      try {
        reflectApply(getter, { name: 'x', message: 'y', code: 1 }, []);
      } catch {
        threwFake = true;
      }
      if (!threwFake) continue;

      reflectApply(
        getter,
        Object.setPrototypeOf(new DOMException(''), null),
        []
      );
      reflectApply(
        getter,
        Object.setPrototypeOf(new DOMException(''), Object.prototype),
        []
      );
      return getter;
    } catch {
      // Probe failed for this getter; try next.
    }
  }
  return undefined;
})();
const DOM_EXCEPTION_BRAND_SYMBOLS: readonly symbol[] = (() => {
  if (typeof DOMException !== 'function') return [];
  try {
    return Object.getOwnPropertySymbols(new DOMException('')).filter(
      (sym) => !WELL_KNOWN_SYMBOLS.has(sym)
    );
  } catch {
    return [];
  }
})();
const MAP_ITERATOR_NEXT = Object.getPrototypeOf(new Map().entries())?.next as
  (() => unknown) | undefined;
const SET_ITERATOR_NEXT = Object.getPrototypeOf(new Set().values())?.next as
  (() => unknown) | undefined;
const ARRAY_ITERATOR_NEXT = Object.getPrototypeOf([].values())?.next as
  (() => unknown) | undefined;
const STRING_ITERATOR_NEXT = Object.getPrototypeOf(''[Symbol.iterator]())
  ?.next as (() => unknown) | undefined;
const REGEXP_STRING_ITERATOR_NEXT = Object.getPrototypeOf('a'.matchAll(/a/g))
  ?.next as (() => unknown) | undefined;
const GENERATOR_RETURN = Object.getPrototypeOf(
  (function* () {
    yield 0;
  })()
)?.return as ((value?: unknown) => unknown) | undefined;

type UtilTypesCheck = (value: unknown) => boolean;
type NodeUtilTypes = Partial<Record<string, UtilTypesCheck>>;

const NODE_UTIL_SLOT_CHECK_NAMES = [
  'isNativeError',
  'isDate',
  'isMap',
  'isSet',
  'isRegExp',
  'isPromise',
  'isWeakMap',
  'isWeakSet',
  'isBoxedPrimitive',
  'isAnyArrayBuffer',
  'isArrayBufferView',
  'isArgumentsObject',
  'isGeneratorObject',
  'isMapIterator',
  'isSetIterator',
  'isModuleNamespaceObject',
  'isCryptoKey',
  'isKeyObject',
  'isExternal',
] as const;

function loadNodeUtilTypes(): NodeUtilTypes | undefined {
  try {
    const host = globalThis as {
      process?: {
        getBuiltinModule?: (id: string) => NodeUtilTypes | undefined;
      };
    };
    return host.process?.getBuiltinModule?.('node:util/types');
  } catch {
    return undefined;
  }
}

const NODE_UTIL_TYPES = loadNodeUtilTypes();
const NODE_UTIL_SLOT_CHECKS: UtilTypesCheck[] | undefined = (() => {
  if (!NODE_UTIL_TYPES) return undefined;
  const checks: UtilTypesCheck[] = [];
  for (const name of NODE_UTIL_SLOT_CHECK_NAMES) {
    const fn = NODE_UTIL_TYPES[name];
    if (typeof fn === 'function') checks.push(fn);
  }
  return checks.length > 0 ? checks : undefined;
})();

const OBJECT_PROTO_METHODS = [
  ['toString', Object.prototype.toString],
  ['hasOwnProperty', Object.prototype.hasOwnProperty],
  ['valueOf', Object.prototype.valueOf],
  ['isPrototypeOf', Object.prototype.isPrototypeOf],
  ['propertyIsEnumerable', Object.prototype.propertyIsEnumerable],
] as const;

const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype) as object;
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const ARRAY_BUFFER_DETACHED = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const UINT8_SET = Uint8Array.prototype.set;

function hasOwn(target: object, key: PropertyKey): boolean {
  return reflectApply(objectHasOwnProperty, target, [key]) as boolean;
}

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

function hasNonPlainBuiltInSlot(value: object): boolean {
  if (value instanceof Error) return true;
  if (
    TYPED_ARRAY_TO_STRING_TAG &&
    reflectApply(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined
  ) {
    return true;
  }
  if (NODE_UTIL_SLOT_CHECKS) {
    for (const check of NODE_UTIL_SLOT_CHECKS) {
      if (check(value)) return true;
    }
  } else {
    if (isRealError(value) || hasBuiltInSlot(value)) return true;
    for (const probe of [
      MAP_ITERATOR_NEXT,
      SET_ITERATOR_NEXT,
      GENERATOR_RETURN,
    ]) {
      if (!probe) continue;
      try {
        reflectApply(probe, value, []);
        return true;
      } catch {
        // Not this iterator/generator brand.
      }
    }
  }
  for (const probe of [
    ARRAY_ITERATOR_NEXT,
    STRING_ITERATOR_NEXT,
    REGEXP_STRING_ITERATOR_NEXT,
  ]) {
    if (!probe) continue;
    try {
      reflectApply(probe, value, []);
      return true;
    } catch {
      // Not this iterator brand.
    }
  }
  if (DOM_EXCEPTION_GETTER) {
    try {
      reflectApply(DOM_EXCEPTION_GETTER, value, []);
      return true;
    } catch {
      // Not a DOMException.
    }
  }
  if (DOM_EXCEPTION_BRAND_SYMBOLS.length > 0) {
    try {
      for (const sym of DOM_EXCEPTION_BRAND_SYMBOLS) {
        if (hasOwn(value, sym)) return true;
      }
    } catch {
      return true;
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      reflectApply(WEAK_REF_DEREF, value, []);
      return true;
    } catch {
      // Not a WeakRef.
    }
  }
  if (FINALIZATION_UNREGISTER) {
    try {
      reflectApply(FINALIZATION_UNREGISTER, value, [WEAK_LOOKUP_SENTINEL]);
      return true;
    } catch {
      // Not a FinalizationRegistry.
    }
  }
  if (URL_HREF_GET) {
    try {
      reflectApply(URL_HREF_GET, value, []);
      return true;
    } catch {
      // Not a URL.
    }
  }
  if (URL_SEARCH_PARAMS_HAS) {
    try {
      reflectApply(URL_SEARCH_PARAMS_HAS, value, ['']);
      return true;
    } catch {
      // Not a URLSearchParams.
    }
  }
  if (BLOB_SIZE_GET) {
    try {
      reflectApply(BLOB_SIZE_GET, value, []);
      return true;
    } catch {
      // Not a Blob.
    }
  }
  if (ABORT_SIGNAL_ABORTED_GET) {
    try {
      reflectApply(ABORT_SIGNAL_ABORTED_GET, value, []);
      return true;
    } catch {
      // Not an AbortSignal.
    }
  }
  if (TEXT_ENCODER_ENCODING_GET) {
    try {
      reflectApply(TEXT_ENCODER_ENCODING_GET, value, []);
      return true;
    } catch {
      // Not a TextEncoder.
    }
  }
  if (TEXT_DECODER_ENCODING_GET) {
    try {
      reflectApply(TEXT_DECODER_ENCODING_GET, value, []);
      return true;
    } catch {
      // Not a TextDecoder.
    }
  }
  return false;
}

function isRealError(value: unknown): value is Error {
  if (!value || typeof value !== 'object') return false;
  if (typeof NODE_UTIL_TYPES?.isNativeError === 'function') {
    try {
      return NODE_UTIL_TYPES.isNativeError(value) === true;
    } catch {
      return false;
    }
  }
  try {
    if (hasOwn(value, Symbol.toStringTag)) return false;
    return reflectApply(objectToString, value, []) === '[object Error]';
  } catch {
    return false;
  }
}

function isNativeRealmMethod(
  fn: unknown,
  expectedName: string,
  sameRealmFn: unknown,
  expectedFnProto: unknown
): boolean {
  if (typeof fn !== 'function' || fn === sameRealmFn) return false;
  if (typeof NODE_UTIL_TYPES?.isProxy === 'function') {
    if (NODE_UTIL_TYPES.isProxy(fn)) return false;
  }
  if (Object.getPrototypeOf(fn) !== expectedFnProto) return false;
  return (
    reflectApply(functionToString, fn, []) ===
    `function ${expectedName}() { [native code] }`
  );
}

function isCrossRealmObjectPrototype(proto: object): boolean {
  try {
    if (proto === Object.prototype) return false;
    if (typeof NODE_UTIL_TYPES?.isProxy === 'function') {
      if (NODE_UTIL_TYPES.isProxy(proto)) return false;
    }
    if (Object.getPrototypeOf(proto) !== null) return false;
    if (Object.keys(proto).length > 0) return false;
    if (Object.getOwnPropertySymbols(proto).length > 0) return false;
    if (hasOwn(proto, 'toJSON')) return false;
    const ctorDesc = Object.getOwnPropertyDescriptor(proto, 'constructor');
    if (
      !ctorDesc ||
      ctorDesc.enumerable !== false ||
      !hasOwn(ctorDesc, 'value') ||
      typeof ctorDesc.value !== 'function'
    ) {
      return false;
    }
    const ctor = ctorDesc.value;
    if (ctor === Object) return false;
    if (typeof NODE_UTIL_TYPES?.isProxy === 'function') {
      if (NODE_UTIL_TYPES.isProxy(ctor)) return false;
    }
    if (
      reflectApply(functionToString, ctor, []) !==
      'function Object() { [native code] }'
    ) {
      return false;
    }
    const ctorProtoDesc = Object.getOwnPropertyDescriptor(ctor, 'prototype');
    if (
      !ctorProtoDesc ||
      !hasOwn(ctorProtoDesc, 'value') ||
      ctorProtoDesc.value !== proto ||
      ctorProtoDesc.writable !== false ||
      ctorProtoDesc.enumerable !== false ||
      ctorProtoDesc.configurable !== false
    ) {
      return false;
    }
    const fnProto = Object.getPrototypeOf(ctor);
    if (
      typeof fnProto !== 'function' ||
      fnProto === Function.prototype ||
      Object.getPrototypeOf(fnProto) !== proto
    ) {
      return false;
    }
    if (typeof NODE_UTIL_TYPES?.isProxy === 'function') {
      if (NODE_UTIL_TYPES.isProxy(fnProto)) return false;
    }
    if (
      reflectApply(functionToString, fnProto, []) !==
      'function () { [native code] }'
    ) {
      return false;
    }
    for (const [methodName, sameRealmFn] of OBJECT_PROTO_METHODS) {
      const desc = Object.getOwnPropertyDescriptor(proto, methodName);
      if (
        !desc ||
        desc.enumerable !== false ||
        !hasOwn(desc, 'value') ||
        !isNativeRealmMethod(desc.value, methodName, sameRealmFn, fnProto)
      ) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

function isPlainDossierRecord(
  value: unknown
): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    const hasPlainProto =
      proto === Object.prototype ||
      proto === null ||
      (typeof proto === 'object' && isCrossRealmObjectPrototype(proto));
    if (!hasPlainProto) return false;
    if (hasOwn(value, Symbol.toStringTag)) return false;
    if (reflectApply(objectToString, value, []) !== '[object Object]') {
      return false;
    }
    if (hasNonPlainBuiltInSlot(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function defineDossierValue(
  target: Record<string, unknown>,
  key: string,
  value: unknown
): void {
  const desc = Object.create(null) as PropertyDescriptor;
  desc.value = value;
  desc.enumerable = true;
  desc.writable = true;
  desc.configurable = true;
  Object.defineProperty(target, key, desc);
}

function appendArrayValue<T>(target: T[], value: T): void {
  const desc = Object.create(null) as PropertyDescriptor;
  desc.value = value;
  desc.enumerable = true;
  desc.writable = true;
  desc.configurable = true;
  Object.defineProperty(target, target.length, desc);
}

function defineDossierFields<T extends object>(
  target: T,
  fields: Record<string, unknown>
): T {
  for (const key of Object.keys(fields))
    defineDossierValue(
      target as unknown as Record<string, unknown>,
      key,
      fields[key]
    );
  return target;
}

function realArrayBufferByteLength(buffer: unknown): number | null {
  if (!buffer || typeof buffer !== 'object' || !ARRAY_BUFFER_BYTE_LENGTH)
    return null;
  try {
    const byteLength = reflectApply(ARRAY_BUFFER_BYTE_LENGTH, buffer, []);
    if (typeof byteLength !== 'number' || byteLength < 0) return null;
    if (
      ARRAY_BUFFER_DETACHED &&
      reflectApply(ARRAY_BUFFER_DETACHED, buffer, []) === true
    )
      return null;
    return byteLength;
  } catch {
    return null;
  }
}

function cloneRealUint8Array(value: unknown): Uint8Array | null {
  if (!value || typeof value !== 'object') return null;
  try {
    if (
      (TYPED_ARRAY_TO_STRING_TAG
        ? reflectApply(TYPED_ARRAY_TO_STRING_TAG, value, [])
        : undefined) !== 'Uint8Array'
    )
      return null;
    const buffer = TYPED_ARRAY_BUFFER
      ? reflectApply(TYPED_ARRAY_BUFFER, value, [])
      : undefined;
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET
      ? reflectApply(TYPED_ARRAY_BYTE_OFFSET, value, [])
      : undefined;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH
      ? reflectApply(TYPED_ARRAY_BYTE_LENGTH, value, [])
      : undefined;
    const backingLength = realArrayBufferByteLength(buffer);
    if (
      backingLength === null ||
      typeof byteOffset !== 'number' ||
      typeof byteLength !== 'number' ||
      byteOffset < 0 ||
      byteLength < 0 ||
      byteLength > MAX_DOSSIER_IMAGE_BYTES ||
      byteOffset + byteLength > backingLength
    ) {
      return null;
    }
    const copy = new Uint8Array(byteLength);
    reflectApply(UINT8_SET, copy, [
      new Uint8Array(buffer as ArrayBuffer, byteOffset, byteLength),
    ]);
    return copy;
  } catch {
    return null;
  }
}

function cloneRealArrayBuffer(value: unknown): ArrayBuffer | null {
  const byteLength = realArrayBufferByteLength(value);
  if (byteLength === null || byteLength > MAX_DOSSIER_IMAGE_BYTES) return null;
  try {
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
  requireEnumerable = false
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
  if (requireEnumerable && desc.enumerable !== true)
    return { present: false, value: undefined };
  if (hasOwn(desc, 'get') || hasOwn(desc, 'set')) {
    try {
      return {
        present: true,
        value: desc.get ? reflectApply(desc.get, target, []) : undefined,
      };
    } catch {
      rejectDossierInput('Property getter threw while reading dossier input.');
    }
  }
  return { present: true, value: desc.value };
}

type CapturedArray = {
  kind: 'array';
  length: number;
  items: unknown[];
};

type CapturedRecord = {
  kind: 'record';
  entries: { key: string; enumerable: boolean; value: unknown }[];
};

type CapturedObject = CapturedArray | CapturedRecord;

type SnapshotBudget = {
  visited: number;
  descriptors: number;
  textChars: number;
  cache: Map<object, CapturedObject>;
};

type StrictSnapshotState = {
  seen: Set<object>;
  budget: SnapshotBudget;
};

function chargeText(
  value: string,
  path: string,
  budget: SnapshotBudget
): string {
  budget.textChars += value.length;
  if (budget.textChars > MAX_DOSSIER_TEXT_CHARS) {
    rejectDossierInput(path + ' exceeds maximum text size budget.');
  }
  return value;
}

function captureArrayOnce(
  array: unknown[],
  path: string,
  budget: SnapshotBudget
): CapturedArray {
  const cached = budget.cache.get(array);
  if (cached) {
    if (cached.kind !== 'array')
      rejectDossierInput(path + ' changed array kind.');
    return cached;
  }
  budget.descriptors += 1;
  if (budget.descriptors > MAX_DOSSIER_DESCRIPTORS) {
    rejectDossierInput(path + ' exceeds maximum descriptor lookup budget.');
  }
  const length = readOwnDossierField(array, 'length').value;
  if (
    typeof length !== 'number' ||
    !Number.isSafeInteger(length) ||
    length < 0 ||
    Object.is(length, -0) ||
    length > MAX_ARRAY_LENGTH
  ) {
    rejectDossierInput(path + ' has an invalid array length.');
  }
  if (length > MAX_DOSSIER_NODES - budget.visited) {
    rejectDossierInput(path + ' exceeds maximum snapshot node budget.');
  }
  let keys: (string | symbol)[];
  try {
    keys = Reflect.ownKeys(array);
  } catch {
    rejectDossierInput(path + ' could not be inspected.');
  }
  const elementKeyCount = keys.includes('length')
    ? keys.length - 1
    : keys.length;
  budget.descriptors += elementKeyCount;
  if (budget.descriptors > MAX_DOSSIER_DESCRIPTORS) {
    rejectDossierInput(path + ' exceeds maximum descriptor lookup budget.');
  }
  if (keys.length > MAX_DOSSIER_NODES - budget.visited + 1) {
    rejectDossierInput(path + ' exceeds maximum snapshot node budget.');
  }
  // Capture every own property descriptor in one pass before invoking any getter,
  // rejecting symbol keys, out-of-range indices, extra properties, and sparse holes.
  const arrayDescriptors = new Map<number, PropertyDescriptor>();
  for (const key of keys) {
    if (typeof key === 'symbol')
      rejectDossierInput(path + ' has a symbol key.');
    if (key === 'length') continue;
    const index = Number(key);
    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= length ||
      String(index) !== key
    ) {
      rejectDossierInput(
        path + ' has an extra or out-of-range array property ' + key + '.'
      );
    }
    let descriptor: PropertyDescriptor | undefined;
    try {
      descriptor = Object.getOwnPropertyDescriptor(array, key);
    } catch {
      rejectDossierInput(path + '[' + key + '] descriptor could not be read.');
    }
    if (!descriptor || descriptor.enumerable !== true) {
      rejectDossierInput(path + '[' + key + '] is missing or not enumerable.');
    }
    arrayDescriptors.set(index, descriptor);
  }
  if (arrayDescriptors.size !== length) {
    rejectDossierInput(path + ' is a sparse array.');
  }
  const items: unknown[] = [];
  for (let index = 0; index < length; index += 1) {
    const descriptor = arrayDescriptors.get(index);
    if (!descriptor)
      rejectDossierInput(path + '[' + index + '] is a sparse array hole.');
    appendArrayValue(
      items,
      readOwnDossierField(array, String(index), descriptor).value
    );
  }
  const captured: CapturedArray = { kind: 'array', length, items };
  budget.cache.set(array, captured);
  return captured;
}

function captureRecordOnce(
  record: object,
  path: string,
  budget: SnapshotBudget
): CapturedRecord {
  const cached = budget.cache.get(record);
  if (cached) {
    if (cached.kind !== 'record')
      rejectDossierInput(path + ' changed object kind.');
    return cached;
  }
  if (!isPlainDossierRecord(record))
    rejectDossierInput(path + ' must be a plain object.');
  let keys: (string | symbol)[];
  try {
    keys = Reflect.ownKeys(record);
  } catch {
    rejectDossierInput(path + ' could not be inspected.');
  }
  budget.descriptors += keys.length;
  if (budget.descriptors > MAX_DOSSIER_DESCRIPTORS) {
    rejectDossierInput(path + ' exceeds maximum descriptor lookup budget.');
  }
  if (keys.length > MAX_DOSSIER_NODES - budget.visited) {
    rejectDossierInput(path + ' exceeds maximum snapshot node budget.');
  }
  const descriptors: [string, PropertyDescriptor][] = [];
  for (const key of keys) {
    if (typeof key === 'symbol')
      rejectDossierInput(path + ' has a symbol key.');
    let descriptor: PropertyDescriptor | undefined;
    try {
      descriptor = Object.getOwnPropertyDescriptor(record, key);
    } catch {
      rejectDossierInput(path + '.' + key + ' descriptor could not be read.');
    }
    if (!descriptor)
      rejectDossierInput(path + '.' + key + ' descriptor is missing.');
    appendArrayValue(descriptors, [key, descriptor]);
  }
  const entries: { key: string; enumerable: boolean; value: unknown }[] = [];
  for (const [key, descriptor] of descriptors) {
    if (descriptor.enumerable !== true) {
      appendArrayValue(entries, {
        key,
        enumerable: false,
        value: undefined,
      });
      continue;
    }
    const read = readOwnDossierField(record, key, descriptor);
    appendArrayValue(entries, {
      key,
      enumerable: true,
      value: read.value,
    });
  }
  const captured: CapturedRecord = { kind: 'record', entries };
  budget.cache.set(record, captured);
  return captured;
}

/**
 * Copy untrusted dossier JSON once into fresh null-prototype plain data.
 *
 * Rejects undefined, -0, non-finite numbers, bigint, functions, symbols,
 * cycles, excessive nesting, descriptor or DAG expansion, non-plain objects,
 * symbol keys, non-enumerable own keys, sparse arrays, arrays with extra or
 * out-of-range properties, and unknown keys on allowlisted manifest objects.
 * Each object identity's descriptors and getters are read at most once per
 * verifyKarDossier call. Inherited properties are never read.
 */
function snapshotDossierJson(
  value: unknown,
  path: string,
  state: StrictSnapshotState,
  allowedKeys: ReadonlySet<string> | null,
  depth = 0
): unknown {
  state.budget.visited += 1;
  if (state.budget.visited > MAX_DOSSIER_NODES)
    rejectDossierInput(path + ' exceeds maximum snapshot node budget.');
  if (allowedKeys !== null && (value === null || typeof value !== 'object')) {
    rejectDossierInput(path + ' must be a plain object.');
  }
  if (value === null) return null;
  if (value === undefined)
    rejectDossierInput(path + ' is undefined; use null or omit the field.');
  const type = typeof value;
  if (type === 'string') return chargeText(value as string, path, state.budget);
  if (type === 'boolean') return value;
  if (type === 'number') {
    const number = value as number;
    if (!Number.isFinite(number))
      rejectDossierInput(path + ' is not a finite number.');
    if (Object.is(number, -0))
      rejectDossierInput(path + ' is -0, which is not a JSON value.');
    return number;
  }
  if (type !== 'object')
    rejectDossierInput(path + ' is not a JSON value (' + type + ').');
  if (depth > MAX_DOSSIER_DEPTH)
    rejectDossierInput(path + ' exceeds maximum nesting depth.');
  const object = value as object;
  if (state.seen.has(object)) rejectDossierInput(path + ' is circular.');
  state.seen.add(object);
  try {
    if (safeIsArray(object)) {
      if (allowedKeys !== null)
        rejectDossierInput(path + ' must be a plain object.');
      const captured = captureArrayOnce(object, path, state.budget);
      const out: unknown[] = [];
      for (let index = 0; index < captured.length; index += 1) {
        appendArrayValue(
          out,
          snapshotDossierJson(
            captured.items[index],
            path + '[' + index + ']',
            state,
            null,
            depth + 1
          )
        );
      }
      return out;
    }
    const captured = captureRecordOnce(object, path, state.budget);
    const out = Object.create(null) as Record<string, unknown>;
    for (const entry of captured.entries) {
      if (!entry.enumerable)
        rejectDossierInput(path + '.' + entry.key + ' is not enumerable.');
      if (allowedKeys && !allowedKeys.has(entry.key))
        rejectDossierInput(path + '.' + entry.key + ' is not a known key.');
      let nestedAllowed: ReadonlySet<string> | null = null;
      if (path === 'manifest' && entry.key === 'image')
        nestedAllowed = DOSSIER_MANIFEST_IMAGE_KEYS;
      defineDossierValue(
        out,
        entry.key,
        snapshotDossierJson(
          entry.value,
          path + '.' + entry.key,
          state,
          nestedAllowed,
          depth + 1
        )
      );
    }
    return out;
  } finally {
    state.seen.delete(object);
  }
}

/**
 * Copy graph and plan once into fresh null-prototype plain data and pure data
 * arrays. Graph and plan must consist of plain objects, dense arrays, and
 * non-executable scalar data (no custom prototypes, symbol keys, functions,
 * binary buffers, -0, cycles, or excessive DAG/descriptor expansion).
 * Each object identity's descriptors and getters are read at most once per
 * verifyKarDossier call.
 */
function snapshotDossierGraphValue(
  value: unknown,
  state: StrictSnapshotState,
  depth = 0
): unknown {
  state.budget.visited += 1;
  if (state.budget.visited > MAX_DOSSIER_NODES)
    rejectDossierInput('graph/plan exceeds maximum snapshot node budget.');
  if (value === null || value === undefined) return value;
  const type = typeof value;
  if (type === 'string')
    return chargeText(value as string, 'graph/plan', state.budget);
  if (type === 'boolean') return value;
  if (type === 'number') {
    if (!Number.isFinite(value as number) || Object.is(value as number, -0))
      rejectDossierInput(
        'graph/plan contains a non-finite number or -0, which is not a JSON value.'
      );
    return value;
  }
  if (type === 'function' || type === 'symbol' || type === 'bigint') {
    rejectDossierInput('graph/plan contains a non-data value (' + type + ').');
  }
  if (depth > MAX_DOSSIER_DEPTH)
    rejectDossierInput('graph/plan exceeds maximum nesting depth.');
  const object = value as object;
  if (state.seen.has(object)) rejectDossierInput('graph/plan is circular.');
  state.seen.add(object);
  try {
    if (safeIsArray(object)) {
      const captured = captureArrayOnce(object, 'graph/plan', state.budget);
      const out: unknown[] = [];
      for (let index = 0; index < captured.length; index += 1) {
        appendArrayValue(
          out,
          snapshotDossierGraphValue(captured.items[index], state, depth + 1)
        );
      }
      return out;
    }
    const captured = captureRecordOnce(object, 'graph/plan', state.budget);
    const out = Object.create(null) as Record<string, unknown>;
    for (const entry of captured.entries) {
      if (!entry.enumerable) continue;
      defineDossierValue(
        out,
        entry.key,
        snapshotDossierGraphValue(entry.value, state, depth + 1)
      );
    }
    return out;
  } finally {
    state.seen.delete(object);
  }
}

/** Pin the image to a fresh copy of the bytes a mounted image would be remounted from. */
function snapshotDossierImage(
  image: unknown,
  budget?: SnapshotBudget
): Uint8Array | ArrayBuffer {
  const realU8 = cloneRealUint8Array(image);
  if (realU8) return realU8;
  const realBuf = cloneRealArrayBuffer(image);
  if (realBuf) return realBuf;
  if (image && typeof image === 'object') {
    const mountedKeys = [
      'bytes',
      'stateRoot',
      'commitDigest',
      'commit',
      'objects',
    ] as const;
    const descriptors = new Map<
      (typeof mountedKeys)[number],
      PropertyDescriptor | undefined
    >();
    if (budget) {
      budget.descriptors += mountedKeys.length;
      if (budget.descriptors > MAX_DOSSIER_DESCRIPTORS) {
        rejectDossierInput(
          'Mounted image exceeds maximum descriptor lookup budget.'
        );
      }
    }
    for (const key of mountedKeys) {
      try {
        descriptors.set(key, Object.getOwnPropertyDescriptor(image, key));
      } catch {
        rejectDossierInput('Property descriptor could not be read.');
      }
    }
    const bytesDesc = descriptors.get('bytes');
    const bytesField =
      bytesDesc !== undefined
        ? readOwnDossierField(image, 'bytes', bytesDesc, true)
        : { present: false, value: undefined };
    const mountedBytes = bytesField.present
      ? cloneRealUint8Array(bytesField.value)
      : null;
    if (mountedBytes) {
      const readCaptured = (key: (typeof mountedKeys)[number]): unknown => {
        const desc = descriptors.get(key);
        return desc !== undefined
          ? readOwnDossierField(image, key, desc, true).value
          : undefined;
      };
      const stateRoot = readCaptured('stateRoot');
      const commitDigest = readCaptured('commitDigest');
      const commit = readCaptured('commit');
      const objects = readCaptured('objects');
      if (
        typeof stateRoot === 'string' &&
        typeof commitDigest === 'string' &&
        commit !== undefined &&
        safeIsArray(objects)
      ) {
        return mountedBytes;
      }
    }
  }
  throw new DossierInputError(
    'KAR_IMAGE_REJECTED',
    'KAR image input must be V5 bytes or a mounted V5 image.'
  );
}

export function snapshotDossierInput(input: unknown): DossierVerificationInput {
  if (!isPlainDossierRecord(input))
    rejectDossierInput('Dossier verification input must be a plain object.');
  let keys: (string | symbol)[];
  try {
    keys = Reflect.ownKeys(input);
  } catch {
    rejectDossierInput('Dossier verification input could not be inspected.');
  }
  const ownKeySet = new Set<string>();
  for (const key of keys) {
    if (typeof key === 'symbol')
      rejectDossierInput('Dossier verification input has a symbol key.');
    if (!DOSSIER_INPUT_KEYS.has(key))
      rejectDossierInput(
        'Dossier verification input has an unknown key ' + key + '.'
      );
    ownKeySet.add(key);
  }
  const budget: SnapshotBudget = {
    visited: 0,
    descriptors: 0,
    textChars: 0,
    cache: new Map(),
  };
  // Inspect every known top-level key independently of Reflect.ownKeys before
  // invoking any getter, rejecting any Proxy that hides a present field.
  budget.descriptors += DOSSIER_INPUT_KEYS.size;
  if (budget.descriptors > MAX_DOSSIER_DESCRIPTORS) {
    rejectDossierInput(
      'Dossier verification input exceeds maximum descriptor lookup budget.'
    );
  }
  const descriptors: [string, PropertyDescriptor][] = [];
  for (const key of DOSSIER_INPUT_KEYS) {
    let descriptor: PropertyDescriptor | undefined;
    try {
      descriptor = Object.getOwnPropertyDescriptor(input, key);
    } catch {
      rejectDossierInput(
        'Dossier verification input.' + key + ' descriptor could not be read.'
      );
    }
    const listed = ownKeySet.has(key);
    if (descriptor !== undefined && !listed) {
      rejectDossierInput(
        'Dossier verification input.' + key + ' is hidden from ownKeys.'
      );
    }
    if (descriptor === undefined && listed) {
      rejectDossierInput(
        'Dossier verification input.' + key + ' descriptor is missing.'
      );
    }
    if (descriptor !== undefined) {
      if (descriptor.enumerable !== true) {
        rejectDossierInput(
          'Dossier verification input.' + key + ' is not enumerable.'
        );
      }
      appendArrayValue(descriptors, [key, descriptor]);
    }
  }
  const fields = new Map<string, SnapshotField>();
  for (const [key, descriptor] of descriptors) {
    fields.set(key, readOwnDossierField(input, key, descriptor));
  }
  const field = (key: string): SnapshotField =>
    fields.get(key) ?? { present: false, value: undefined };
  const proposition = field('proposition').value;
  if (typeof proposition !== 'string') {
    rejectDossierInput(
      'Dossier verification input.proposition must be a string.'
    );
  }
  chargeText(proposition, 'proposition', budget);
  const rawImage = field('image').value;
  const initialSeen = new Set<object>([input]);
  if (rawImage && typeof rawImage === 'object') {
    initialSeen.add(rawImage);
  }
  const state: StrictSnapshotState = { seen: initialSeen, budget };
  const snapshot = defineDossierFields(
    Object.create(null) as Record<string, unknown>,
    {
      image: snapshotDossierImage(rawImage, budget),
      graph: snapshotDossierGraphValue(field('graph').value, state, 0),
      plan: snapshotDossierGraphValue(field('plan').value, state, 0),
      proposition,
      manifest: snapshotDossierJson(
        field('manifest').value,
        'manifest',
        state,
        DOSSIER_MANIFEST_KEYS,
        0
      ),
      certificate: snapshotDossierJson(
        field('certificate').value,
        'certificate',
        state,
        null,
        0
      ),
    }
  ) as DossierVerificationInput;
  const evaluation = field('evaluation');
  // An absent or undefined evaluation was never compared; null is compared.
  if (evaluation.present && evaluation.value !== undefined) {
    defineDossierValue(
      snapshot as unknown as Record<string, unknown>,
      'evaluation',
      snapshotDossierJson(evaluation.value, 'evaluation', state, null, 0)
    );
  }
  const evidenceMarkdown = field('evidenceMarkdown');
  if (evidenceMarkdown.present && evidenceMarkdown.value !== undefined) {
    if (typeof evidenceMarkdown.value !== 'string') {
      rejectDossierInput(
        'Dossier verification input.evidenceMarkdown must be a string.'
      );
    }
    chargeText(evidenceMarkdown.value, 'evidenceMarkdown', budget);
    defineDossierValue(
      snapshot as unknown as Record<string, unknown>,
      'evidenceMarkdown',
      evidenceMarkdown.value
    );
  }
  return snapshot;
}

export function dossierFailure(
  error: unknown,
  defaultCode = 'KAR_RESULT_INVALID',
  defaultReason = 'Dossier verification failed.'
): KarVerification {
  try {
    if (error instanceof DossierInputError || error instanceof KarError) {
      const code = error.code;
      const message = error.message;
      return {
        ok: false,
        code:
          typeof code === 'string' && ALLOWED_KAR_FAILURE_CODES.has(code)
            ? code
            : defaultCode,
        reason: typeof message === 'string' ? message : defaultReason,
      };
    }
    if (isRealError(error)) {
      const message = error.message;
      return {
        ok: false,
        code: defaultCode,
        reason: typeof message === 'string' ? message : defaultReason,
      };
    }
    return { ok: false, code: defaultCode, reason: defaultReason };
  } catch {
    return { ok: false, code: defaultCode, reason: defaultReason };
  }
}

export function normalizeFailureVerdict(
  verdict: KarVerification
): KarVerification {
  let rawCode: unknown;
  let rawReason: unknown;
  let rawStatus: unknown;
  try {
    if (verdict && typeof verdict === 'object') {
      rawCode = readOwnDossierField(verdict, 'code', undefined, true).value;
      rawReason = readOwnDossierField(verdict, 'reason', undefined, true).value;
      rawStatus = readOwnDossierField(verdict, 'status', undefined, true).value;
    }
  } catch {
    return {
      ok: false,
      code: 'KAR_RESULT_INVALID',
      reason: 'Dossier verification failed.',
    };
  }
  const code =
    typeof rawCode === 'string' && ALLOWED_KAR_FAILURE_CODES.has(rawCode)
      ? rawCode
      : 'KAR_RESULT_INVALID';
  const reason =
    typeof rawReason === 'string' ? rawReason : 'Dossier verification failed.';
  return typeof rawStatus === 'string'
    ? { ok: false, code, reason, status: rawStatus as Status }
    : { ok: false, code, reason };
}

/**
 * Recompute the dossier and compare committed fields.
 * Filesystem access stays in the caller.
 * The input, graph, plan, manifest, certificate, and evaluation are snapshotted
 * once (reading each object identity's descriptors/getters at most once) into
 * null-prototype plain data, and malformed inputs fail closed with { ok: false }.
 */
export function verifyKarDossier(
  input: DossierVerificationInput
): KarVerification {
  try {
    return verifyDossierSnapshot(snapshotDossierInput(input));
  } catch (error) {
    return dossierFailure(error);
  }
}

function verifyDossierSnapshot(
  input: DossierVerificationInput
): KarVerification {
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
  if (!verdict.ok) return normalizeFailureVerdict(verdict);
  let actual: KarDossier;
  try {
    actual = createDossierFromSnapshot(input);
  } catch (error) {
    return dossierFailure(
      error,
      'KAR_RESULT_MISMATCH',
      'Dossier recomputation failed.'
    );
  }
  return compareDossierToActual(input, actual);
}

export function compareDossierToActual(
  input: DossierVerificationInput,
  actual: KarDossier
): KarVerification {
  if (!input || typeof input !== 'object') {
    return {
      ok: false,
      code: 'KAR_RESULT_INVALID',
      reason: 'Dossier verification input must be a plain object.',
    };
  }
  const manifest = readOwnDossierField(input, 'manifest');
  if (canonicalize(manifest.value) !== canonicalize(actual.manifest)) {
    return {
      ok: false,
      code: 'KAR_RESULT_MISMATCH',
      reason: 'dossier manifest mismatch',
      status: actual.status,
    };
  }
  const certificate = readOwnDossierField(input, 'certificate');
  if (canonicalize(certificate.value) !== canonicalize(actual.certificate)) {
    return {
      ok: false,
      code: 'KAR_RESULT_MISMATCH',
      reason: 'dossier certificate mismatch',
      status: actual.status,
    };
  }
  const evaluation = readOwnDossierField(input, 'evaluation');
  if (
    evaluation.present &&
    evaluation.value !== undefined &&
    canonicalize(evaluation.value) !== canonicalize(actual.evaluation)
  ) {
    return {
      ok: false,
      code: 'KAR_RESULT_MISMATCH',
      reason: 'dossier result mismatch',
      status: actual.status,
    };
  }
  const evidenceMarkdown = readOwnDossierField(input, 'evidenceMarkdown');
  if (
    evidenceMarkdown.present &&
    evidenceMarkdown.value !== undefined &&
    evidenceMarkdown.value !== renderKarDossier(actual)
  ) {
    return {
      ok: false,
      code: 'KAR_RESULT_MISMATCH',
      reason: 'dossier rendering mismatch',
      status: actual.status,
    };
  }
  return { ok: true, code: 'VERIFIED', reason: '', status: actual.status };
}

function dossierFromEvaluation(
  session: KarSession,
  evaluation: KarEvaluation
): KarDossier {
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
    roots: {
      ...evaluation.certificate.roots,
      stateRoot: evaluation.image.stateRoot,
    },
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
  session: KarSession
): KarDossierFrontier {
  const evidenceIds = evaluation.frontiers[frontier];
  const evidence = evidenceIds.map(
    (id) => byId.get(id) ?? evidenceRow(session, id, [frontier])
  );
  return { frontier, evidenceIds, evidence };
}

function evidenceRow(
  session: KarSession,
  id: string,
  frontiers: Frontier[]
): KarSelectedEvidence {
  const object = session.objects.get(id);
  const row: KarSelectedEvidence = { id, frontiers };
  const text = object?.text ?? session.texts.get(id);
  if (text !== undefined) row.text = text;
  if (object?.source !== undefined) row.source = object.source;
  if (object?.metadata !== undefined) row.metadata = object.metadata;
  return row;
}

function pushEvidence(
  lines: string[],
  rows: readonly KarSelectedEvidence[]
): void {
  if (rows.length === 0) {
    lines.push('(none)');
    return;
  }
  for (const row of rows) {
    const source = row.source ? `  source ${row.source}` : '';
    const frontiers =
      row.frontiers.length > 0 ? `  frontiers ${row.frontiers.join(',')}` : '';
    lines.push(`${row.id}${source}${frontiers}`);
    if (row.text !== undefined) lines.push(row.text);
  }
}
