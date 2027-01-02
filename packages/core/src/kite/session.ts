import {
  collapseKiteQuestion,
  parseKiteContract,
  resolveKiteBounds,
} from './contract.js';
import { certificateFromResult } from './certificate.js';
import { dependenciesFromDerivation } from './dependencies.js';
import { deriveKiteWorld } from './derivation.js';
import { discoverObligation, mountKiteImage } from './discover.js';
import { KiteError } from './errors.js';
import {
  parseAsOf,
  parseKiteChanges,
  parseKiteCompleteness,
  parseKiteRules,
  parseSemanticRoot,
} from './rules.js';
import {
  KITE_RESULT_FORMAT,
  KITE_WORLD_FORMAT,
  type KiteBounds,
  type KiteChangeSet,
  type KiteCompleteness,
  type KiteContract,
  type KiteRetrieval,
  type KiteRules,
  type KiteSessionResult,
  type KiteWorld,
} from './types.js';

export type KiteSession = {
  image: Uint8Array;
  contract: KiteContract;
  rules: KiteRules;
  completeness: KiteCompleteness;
  changes: KiteChangeSet;
  bounds: KiteBounds;
  semanticRoot: string | null;
};

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const TYPED_ARRAY_PROTO = OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype);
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
const TYPED_ARRAY_COPY_WITHIN = TYPED_ARRAY_PROTO.copyWithin;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const ARRAY_BUFFER_DETACHED = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATA_VIEW_BUFFER = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'buffer'
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};
const SEMANTIC_ROOT_RE = /^sha256-[0-9a-f]{64}$/;

function isDetachedArrayBuffer(buffer: ArrayBufferLike): boolean {
  if (ARRAY_BUFFER_DETACHED) {
    try {
      return Boolean(REFLECT_APPLY(ARRAY_BUFFER_DETACHED, buffer, []));
    } catch {
      // SharedArrayBuffer or non-ArrayBuffer
    }
  }
  try {
    new Uint8Array(buffer as ArrayBuffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function hasBuiltinBrand(value: object): boolean {
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  if (value instanceof Error) return true;
  try {
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  try {
    REFLECT_APPLY(DATE_GET_TIME, value, []);
    return true;
  } catch {
    /* not Date */
  }
  try {
    REFLECT_APPLY(MAP_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Map */
  }
  try {
    REFLECT_APPLY(SET_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Set */
  }
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    /* not Promise */
  }
  if (REGEXP_SOURCE) {
    try {
      REFLECT_APPLY(REGEXP_SOURCE, value, []);
      return true;
    } catch {
      /* not RegExp */
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined)
        return true;
    } catch {
      /* not TypedArray */
    }
  }
  if (DATA_VIEW_BUFFER) {
    try {
      REFLECT_APPLY(DATA_VIEW_BUFFER, value, []);
      return true;
    } catch {
      /* not DataView */
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  for (const fn of [
    STRING_VALUE_OF,
    NUMBER_VALUE_OF,
    BOOLEAN_VALUE_OF,
    SYMBOL_VALUE_OF,
    ...(BIGINT_VALUE_OF ? [BIGINT_VALUE_OF] : []),
  ]) {
    try {
      REFLECT_APPLY(fn, value, []);
      return true;
    } catch {
      /* not boxed primitive */
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function ownField(record: Record<string, unknown>, key: string): unknown {
  return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
}

function safeOwnField(
  record: Record<string, unknown>,
  key: string,
  path: string
): unknown {
  try {
    return ownField(record, key);
  } catch {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      `Unable to read ${path}.`,
      path
    );
  }
}

function hasInvalidUtf16(value: string): boolean {
  if (value.includes('\u0000')) return true;
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < value.length ? value.charCodeAt(i + 1) : 0;
      if (next < 0xdc00 || next > 0xdfff) return true;
      i += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

function wrapKiteStep<T>(
  code:
    | 'KITE_CONTRACT_INVALID'
    | 'KITE_RULES_INVALID'
    | 'KITE_GRAPH_INVALID'
    | 'BOUND_EXCEEDED',
  message: string,
  path: string,
  fn: () => T
): T {
  try {
    return fn();
  } catch (error) {
    if (error instanceof KiteError) throw error;
    throw new KiteError(code, message, path, error);
  }
}

function assertCleanSessionText(
  contract: KiteContract,
  rules: KiteRules
): void {
  if (hasInvalidUtf16(contract.question)) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Question must not contain NUL bytes or lone UTF-16 surrogates.',
      'question'
    );
  }
  if (hasInvalidUtf16(rules.proposition)) {
    throw new KiteError(
      'KITE_RULES_INVALID',
      'Proposition must not contain NUL bytes or lone UTF-16 surrogates.',
      'rules.proposition'
    );
  }
}

function snapshotSession(session: KiteSession): KiteSession {
  if (!isPlainRecord(session)) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'KITE session must be a plain object.',
      'session'
    );
  }
  const rawImage = safeOwnField(session, 'image', 'session.image');
  const rawContract = safeOwnField(session, 'contract', 'session.contract');
  const rawRules = safeOwnField(session, 'rules', 'session.rules');
  const rawCompleteness = safeOwnField(
    session,
    'completeness',
    'session.completeness'
  );
  const rawChanges = safeOwnField(session, 'changes', 'session.changes');
  const rawBounds = safeOwnField(session, 'bounds', 'session.bounds');
  const rawSemanticRoot = safeOwnField(
    session,
    'semanticRoot',
    'session.semanticRoot'
  );
  if (
    rawSemanticRoot !== null &&
    (typeof rawSemanticRoot !== 'string' ||
      !SEMANTIC_ROOT_RE.test(rawSemanticRoot))
  ) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Session semanticRoot must be null or a valid sha256 digest.',
      'session.semanticRoot'
    );
  }
  const image = copyImage(rawImage);
  const contract = wrapKiteStep(
    'KITE_CONTRACT_INVALID',
    'Session contract could not be read.',
    'session.contract',
    () => parseKiteContract(rawContract)
  );
  const rules = wrapKiteStep(
    'KITE_RULES_INVALID',
    'Session rules could not be read.',
    'session.rules',
    () => parseKiteRules(rawRules, contract)
  );
  assertCleanSessionText(contract, rules);
  const completeness = wrapKiteStep(
    'KITE_RULES_INVALID',
    'Session completeness could not be read.',
    'session.completeness',
    () => parseKiteCompleteness(rawCompleteness, rules)
  );
  const changes = wrapKiteStep(
    'KITE_RULES_INVALID',
    'Session changes could not be read.',
    'session.changes',
    () => parseKiteChanges(rawChanges, contract)
  );
  const bounds = wrapKiteStep(
    'BOUND_EXCEEDED',
    'Session bounds could not be read.',
    'session.bounds',
    () => resolveKiteBounds(rawBounds)
  );
  return {
    image,
    contract,
    rules,
    completeness,
    changes,
    bounds,
    semanticRoot: rawSemanticRoot,
  };
}

export function createKiteSession(input: {
  image: Uint8Array | ArrayBuffer;
  graph?: unknown;
  contract: unknown;
  rules: unknown;
  completeness?: unknown;
  changes?: unknown;
  bounds?: unknown;
}): KiteSession {
  if (!isPlainRecord(input)) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Session input must be an object.',
      'input'
    );
  }
  const rawImage = safeOwnField(input, 'image', 'input.image');
  const rawGraph = safeOwnField(input, 'graph', 'input.graph');
  const rawContract = safeOwnField(input, 'contract', 'input.contract');
  const rawRules = safeOwnField(input, 'rules', 'input.rules');
  const rawCompleteness = safeOwnField(
    input,
    'completeness',
    'input.completeness'
  );
  const rawChanges = safeOwnField(input, 'changes', 'input.changes');
  const rawBounds = safeOwnField(input, 'bounds', 'input.bounds');
  const contract = wrapKiteStep(
    'KITE_CONTRACT_INVALID',
    'Contract could not be read.',
    'contract',
    () => parseKiteContract(rawContract)
  );
  const rules = wrapKiteStep(
    'KITE_RULES_INVALID',
    'Rules could not be read.',
    'rules',
    () => parseKiteRules(rawRules, contract)
  );
  assertCleanSessionText(contract, rules);
  const completeness = wrapKiteStep(
    'KITE_RULES_INVALID',
    'Completeness could not be read.',
    'completeness',
    () => parseKiteCompleteness(rawCompleteness, rules)
  );
  const changes = wrapKiteStep(
    'KITE_RULES_INVALID',
    'Changes could not be read.',
    'changes',
    () => parseKiteChanges(rawChanges, contract)
  );
  const bounds = wrapKiteStep(
    'BOUND_EXCEEDED',
    'Bounds could not be read.',
    'bounds',
    () => resolveKiteBounds(rawBounds)
  );
  const image = copyImage(rawImage);
  mountKiteImage(image);
  const semanticRoot = wrapKiteStep(
    'KITE_GRAPH_INVALID',
    'Graph could not be read.',
    'graph',
    () => parseSemanticRoot(rawGraph)
  );
  return {
    image,
    contract,
    rules,
    completeness,
    changes,
    bounds,
    semanticRoot,
  };
}

export async function evaluateKiteSession(
  session: KiteSession,
  options: { question?: string; asOf?: string | null } = {}
): Promise<KiteSessionResult> {
  if (!isPlainRecord(options)) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Session evaluation options must be an object.',
      'options'
    );
  }
  // Compare in the contract's own whitespace form, so the question text from
  // the contract file is accepted even when parseKiteContract collapsed it.
  // Read once, so a getter cannot pass the type check with one value and be
  // collapsed from another.
  const snapped = snapshotSession(session);
  const rawQuestion = safeOwnField(options, 'question', 'options.question');
  const question =
    typeof rawQuestion === 'string'
      ? collapseKiteQuestion(rawQuestion)
      : (rawQuestion ?? snapped.contract.question);
  if (question !== snapped.contract.question) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Question does not match the contract.',
      'question'
    );
  }
  const asOf = parseAsOf(safeOwnField(options, 'asOf', 'options.asOf'));
  const mounted = mountKiteImage(snapped.image);
  const objectCount = mounted.v5?.objects.length ?? mounted.byId.size;
  if (objectCount > snapped.bounds.maxGraphNodes) {
    throw new KiteError(
      'BOUND_EXCEEDED',
      'Image object count exceeds maxGraphNodes.',
      'bounds.maxGraphNodes'
    );
  }
  if (snapped.contract.obligations.length > snapped.bounds.maxRetrievals) {
    throw new KiteError(
      'BOUND_EXCEEDED',
      'Obligation count exceeds the retrieval bound.',
      'bounds.maxRetrievals'
    );
  }
  const met = [];
  const unmet = [];
  const retrievals: KiteRetrieval[] = [];
  const obligations = [];
  for (const obligation of snapped.contract.obligations) {
    const found = await discoverObligation(mounted, obligation);
    const row = {
      id: obligation.id,
      kind: obligation.kind,
      hitIds: found.hitIds,
    };
    obligations.push({
      id: obligation.id,
      kind: obligation.kind,
      met: found.hitIds.length > 0,
      hitIds: found.hitIds,
      sources: found.sources,
    });
    if (found.hitIds.length > 0) {
      met.push(row);
      continue;
    }
    unmet.push({ id: row.id, kind: row.kind, hitIds: [] });
    retrievals.push(found.retrieval);
  }
  const world: KiteWorld = {
    format: KITE_WORLD_FORMAT,
    question,
    asOf,
    stateRoot: mounted.image.stateRoot,
    semanticRoot: snapped.semanticRoot,
    obligations,
    rules: snapped.rules,
    completeness: snapped.completeness,
    changes: snapped.changes.changes,
    bounds: snapped.bounds,
  };
  const derivation = deriveKiteWorld(world);
  const dependencies = dependenciesFromDerivation(derivation);
  const result: KiteSessionResult = {
    format: KITE_RESULT_FORMAT,
    verdict: derivation.verdict,
    question,
    asOf,
    stateRoot: world.stateRoot,
    semanticRoot: world.semanticRoot,
    met,
    unmet,
    retrievals,
    worldsChecked: derivation.worldsChecked,
    agrees: derivation.agrees,
    witness: derivation.witness ? { changeIds: [...derivation.witness] } : null,
    bounds: {
      ...snapped.bounds,
      variantsChecked: derivation.variantsChecked,
      counterfactualChanges: derivation.counterfactualChanges,
    },
    certificate: null,
    dependencies,
  };
  result.certificate = certificateFromResult(result, derivation);
  return result;
}

function copyImage(image: unknown): Uint8Array {
  if (!image || typeof image !== 'object') {
    throw new KiteError(
      'KITE_IMAGE_INVALID',
      'Image must be a Uint8Array or ArrayBuffer.',
      'image'
    );
  }
  if (
    TYPED_ARRAY_TO_STRING_TAG &&
    TYPED_ARRAY_BUFFER &&
    TYPED_ARRAY_BYTE_OFFSET &&
    TYPED_ARRAY_BYTE_LENGTH
  ) {
    let tag: unknown;
    try {
      tag = REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, image, []);
    } catch {
      throw new KiteError(
        'KITE_IMAGE_INVALID',
        'Image must be a Uint8Array or ArrayBuffer.',
        'image'
      );
    }
    if (tag === 'Uint8Array') {
      try {
        if (typeof TYPED_ARRAY_COPY_WITHIN === 'function') {
          REFLECT_APPLY(TYPED_ARRAY_COPY_WITHIN, image, [0, 0, 0]);
        }
        const buffer = REFLECT_APPLY(
          TYPED_ARRAY_BUFFER,
          image,
          []
        ) as ArrayBufferLike;
        if (isDetachedArrayBuffer(buffer)) {
          throw new KiteError(
            'KITE_IMAGE_INVALID',
            'Image must be a non-detached Uint8Array or ArrayBuffer.',
            'image'
          );
        }
        const offset = REFLECT_APPLY(
          TYPED_ARRAY_BYTE_OFFSET,
          image,
          []
        ) as number;
        const byteLength = REFLECT_APPLY(
          TYPED_ARRAY_BYTE_LENGTH,
          image,
          []
        ) as number;
        const view = new Uint8Array(buffer, offset, byteLength);
        return view.slice();
      } catch (error) {
        if (error instanceof KiteError) throw error;
        throw new KiteError(
          'KITE_IMAGE_INVALID',
          'Image must be a non-detached Uint8Array or ArrayBuffer.',
          'image'
        );
      }
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    let isArrayBuffer = false;
    try {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, image, []);
      isArrayBuffer = true;
    } catch {
      isArrayBuffer = false;
    }
    if (isArrayBuffer) {
      if (isDetachedArrayBuffer(image as ArrayBuffer)) {
        throw new KiteError(
          'KITE_IMAGE_INVALID',
          'Image must be a non-detached Uint8Array or ArrayBuffer.',
          'image'
        );
      }
      return new Uint8Array(image as ArrayBuffer).slice();
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, image, []);
      return new Uint8Array(image as SharedArrayBuffer).slice();
    } catch {
      // Fall through to unified KITE_IMAGE_INVALID error.
    }
  }
  throw new KiteError(
    'KITE_IMAGE_INVALID',
    'Image must be a Uint8Array or ArrayBuffer.',
    'image'
  );
}
