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
  type KiteObligationResult,
  type KiteRetrieval,
  type KiteRules,
  type KiteSessionResult,
  type KiteWorld,
  type KiteWorldObligation,
} from './types.js';

type KiteErrorCode = KiteError['code'];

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
const OBJ_CREATE = Object.create;
const OBJ_DEFINE_PROPERTY = Object.defineProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const NUMBER_IS_SAFE_INTEGER = Number.isSafeInteger;
const STRING_TRIM = String.prototype.trim;
const REGEXP_TEST = RegExp.prototype.test;
const REFLECT_APPLY = Reflect.apply;
const REFLECT_GET_OWN_PROPERTY_DESCRIPTOR = Reflect.getOwnPropertyDescriptor;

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
const TYPED_ARRAY_COPY_WITHIN = TYPED_ARRAY_PROTO.copyWithin as (
  target: number,
  start: number,
  end?: number
) => unknown;
const UINT8_ARRAY_SET = Uint8Array.prototype.set;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;

function defineIndex<T>(arr: T[], index: number, value: T): void {
  const desc = OBJ_CREATE(null) as PropertyDescriptor;
  desc.value = value;
  desc.writable = true;
  desc.enumerable = true;
  desc.configurable = true;
  OBJ_DEFINE_PROPERTY(arr, index, desc);
}

const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
// get DataView.prototype.buffer only checks the [[DataView]] slot: it never
// throws on a detached ArrayBuffer or an out-of-bounds resizable buffer view.
const DATA_VIEW_BUFFER = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'buffer'
)?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const OBJECT_PROTOTYPE: object = Object.prototype;
const OBJECT_CONSTRUCTOR: object = Object;
const FUNCTION_PROTOTYPE: object = Function.prototype;
const SYMBOL_SPECIES = Symbol.species;
const SYMBOL_TO_STRING_TAG = Symbol.toStringTag;
const UINT8_ARRAY = Uint8Array;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

const BUILTIN_PROTOTYPES = new Set<object>([
  Date.prototype,
  Map.prototype,
  Set.prototype,
  RegExp.prototype,
  WeakMap.prototype,
  WeakSet.prototype,
  Promise.prototype,
  Error.prototype,
  ArrayBuffer.prototype,
  DataView.prototype,
  String.prototype,
  Number.prototype,
  Boolean.prototype,
  Symbol.prototype,
  BigInt.prototype,
]);
if (typeof SharedArrayBuffer === 'function') {
  BUILTIN_PROTOTYPES.add(SharedArrayBuffer.prototype);
}

/**
 * True when Promise.prototype.then can brand-check `value` without running
 * user code. then() calls SpeciesConstructor(value, %Promise%), which reads
 * value.constructor and constructor[Symbol.species]; this only allows the
 * probe when that lookup is fully determined by untouched intrinsics:
 * no own `constructor` (callers reject own `constructor` first), and either a
 * null prototype (constructor is undefined) or the same-realm Object.prototype
 * with an intact data `constructor === Object` and no Symbol.species anywhere
 * on Object's lookup chain. Descriptors are read, never getters.
 */
function isPromiseProbeSideEffectFree(proto: object | null): boolean {
  if (proto === null) {
    return true;
  }
  if (proto !== OBJECT_PROTOTYPE) {
    return false;
  }
  const ctorDesc = REFLECT_GET_OWN_PROPERTY_DESCRIPTOR(
    OBJECT_PROTOTYPE,
    'constructor'
  );
  if (
    ctorDesc === undefined ||
    !REFLECT_APPLY(HAS_OWN, ctorDesc, ['value']) ||
    ctorDesc.value !== OBJECT_CONSTRUCTOR
  ) {
    return false;
  }
  return (
    REFLECT_GET_OWN_PROPERTY_DESCRIPTOR(OBJECT_CONSTRUCTOR, SYMBOL_SPECIES) ===
      undefined &&
    REFLECT_GET_OWN_PROPERTY_DESCRIPTOR(FUNCTION_PROTOTYPE, SYMBOL_SPECIES) ===
      undefined &&
    REFLECT_GET_OWN_PROPERTY_DESCRIPTOR(OBJECT_PROTOTYPE, SYMBOL_SPECIES) ===
      undefined
  );
}

function isExoticBuiltin(value: object, proto: object | null): boolean {
  if (REFLECT_APPLY(SET_HAS, BUILTIN_PROTOTYPES, [value])) {
    return true;
  }
  try {
    REFLECT_APPLY(DATE_GET_TIME, value, []);
    return true;
  } catch {}
  try {
    REFLECT_APPLY(MAP_HAS, value, [undefined]);
    return true;
  } catch {}
  try {
    REFLECT_APPLY(SET_HAS, value, [undefined]);
    return true;
  } catch {}
  try {
    if (REGEXP_SOURCE) {
      REFLECT_APPLY(REGEXP_SOURCE, value, []);
      return true;
    }
  } catch {}
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {}
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {}
  try {
    if (ARRAY_BUFFER_BYTE_LENGTH) {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    }
  } catch {}
  try {
    if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    }
  } catch {}
  try {
    if (
      TYPED_ARRAY_TO_STRING_TAG &&
      REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined
    ) {
      return true;
    }
  } catch {}
  if (DATA_VIEW_BUFFER) {
    try {
      REFLECT_APPLY(DATA_VIEW_BUFFER, value, []);
      return true;
    } catch {}
  }
  if (isPromiseProbeSideEffectFree(proto)) {
    try {
      REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
      return true;
    } catch {}
  }
  try {
    REFLECT_APPLY(STRING_VALUE_OF, value, []);
    return true;
  } catch {}
  try {
    REFLECT_APPLY(NUMBER_VALUE_OF, value, []);
    return true;
  } catch {}
  try {
    REFLECT_APPLY(BOOLEAN_VALUE_OF, value, []);
    return true;
  } catch {}
  try {
    REFLECT_APPLY(SYMBOL_VALUE_OF, value, []);
    return true;
  } catch {}
  try {
    REFLECT_APPLY(BIGINT_VALUE_OF, value, []);
    return true;
  } catch {}
  try {
    const tagDesc = REFLECT_GET_OWN_PROPERTY_DESCRIPTOR(
      value,
      SYMBOL_TO_STRING_TAG
    );
    if (
      tagDesc === undefined ||
      (REFLECT_APPLY(HAS_OWN, tagDesc, ['value']) &&
        typeof tagDesc.value === 'string')
    ) {
      if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
        return true;
      }
    }
  } catch {
    return true;
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') {
    return false;
  }
  try {
    if (ARRAY_IS_ARRAY(value)) {
      return false;
    }
    const proto = OBJ_GET_PROTOTYPE_OF(value) as object | null;
    if (
      proto !== null &&
      proto !== OBJECT_PROTOTYPE &&
      OBJ_GET_PROTOTYPE_OF(proto) !== null
    ) {
      return false;
    }
    // KITE session/options/contract/rules/completeness/changes/obligation
    // records never carry an own `constructor`. Rejecting it (descriptor read,
    // no getter call) keeps Promise brand probing free of user code, closes the
    // `p.constructor = 1` bypass, and rejects cross-realm built-in prototypes
    // such as another realm's Date.prototype, Error.prototype or
    // RegExp.prototype, which all own a `constructor`.
    if (
      REFLECT_GET_OWN_PROPERTY_DESCRIPTOR(value, 'constructor') !== undefined
    ) {
      return false;
    }
    return !isExoticBuiltin(value, proto);
  } catch {
    return false;
  }
}

function ownField(
  record: Record<string, unknown>,
  key: string,
  code: KiteErrorCode,
  message: string,
  path: string
): unknown {
  try {
    return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
  } catch {
    // Any throw here comes from a user getter or Proxy trap (including a
    // forged KiteError): always normalize it to this field's own error.
    throw new KiteError(code, message, path);
  }
}

function readOwnField(
  record: Record<string, unknown>,
  key: string,
  code: KiteErrorCode,
  message: string,
  path: string
): { present: boolean; value: unknown } {
  try {
    if (!REFLECT_APPLY(HAS_OWN, record, [key])) {
      return { present: false, value: undefined };
    }
    return { present: true, value: record[key] };
  } catch {
    // Any throw here comes from a user getter or Proxy trap (including a
    // forged KiteError): always normalize it to this field's own error.
    throw new KiteError(code, message, path);
  }
}

function copyImage(image: unknown): Uint8Array {
  if (!image || typeof image !== 'object') {
    throw new KiteError(
      'KITE_IMAGE_INVALID',
      'Image must be a non-detached Uint8Array or ArrayBuffer.',
      'image'
    );
  }
  if (
    TYPED_ARRAY_TO_STRING_TAG &&
    TYPED_ARRAY_BUFFER &&
    TYPED_ARRAY_BYTE_OFFSET &&
    TYPED_ARRAY_BYTE_LENGTH &&
    ARRAY_BUFFER_BYTE_LENGTH
  ) {
    try {
      if (
        REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, image, []) === 'Uint8Array'
      ) {
        const buffer = REFLECT_APPLY(TYPED_ARRAY_BUFFER, image, []) as unknown;
        // Reject SharedArrayBuffer, detached ArrayBuffer, and out-of-bounds RAB views (Node 20.0+ safe).
        REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, buffer as ArrayBuffer, []);
        new UINT8_ARRAY(buffer as ArrayBuffer, 0, 0);
        REFLECT_APPLY(TYPED_ARRAY_COPY_WITHIN, image, [0, 0, 0]);
        const byteOffset = REFLECT_APPLY(
          TYPED_ARRAY_BYTE_OFFSET,
          image,
          []
        ) as number;
        const byteLength = REFLECT_APPLY(
          TYPED_ARRAY_BYTE_LENGTH,
          image,
          []
        ) as number;
        const view = new UINT8_ARRAY(
          buffer as ArrayBuffer,
          byteOffset,
          byteLength
        );
        const copy = new UINT8_ARRAY(byteLength);
        REFLECT_APPLY(UINT8_ARRAY_SET, copy, [view]);
        return copy;
      }
    } catch {
      // Fall through to ArrayBuffer check or fail closed.
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      const byteLength = REFLECT_APPLY(
        ARRAY_BUFFER_BYTE_LENGTH,
        image as ArrayBuffer,
        []
      ) as number;
      // Node 20.0+-compatible detached ArrayBuffer check.
      new UINT8_ARRAY(image as ArrayBuffer, 0, 0);
      const view = new UINT8_ARRAY(image as ArrayBuffer, 0, byteLength);
      const copy = new UINT8_ARRAY(byteLength);
      REFLECT_APPLY(UINT8_ARRAY_SET, copy, [view]);
      return copy;
    } catch {
      // Not a valid non-detached ArrayBuffer.
    }
  }
  throw new KiteError(
    'KITE_IMAGE_INVALID',
    'Image must be a non-detached Uint8Array or ArrayBuffer.',
    'image'
  );
}

function snapshotDenseArray<T>(
  raw: unknown,
  code: KiteErrorCode,
  label: string,
  path: string,
  maxLength?: number,
  boundMessage?: string,
  boundPath?: string
): T[] {
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(raw);
  } catch {
    throw new KiteError(code, `${label} must be an array.`, path);
  }
  if (!isArr) {
    throw new KiteError(code, `${label} must be an array.`, path);
  }
  const arr = raw as unknown[];
  let len: number;
  try {
    len = arr.length;
  } catch {
    throw new KiteError(code, `${label} length could not be read.`, path);
  }
  if (typeof len !== 'number' || !NUMBER_IS_SAFE_INTEGER(len) || len < 0) {
    throw new KiteError(code, `${label} has an invalid length.`, path);
  }
  if (maxLength !== undefined && len > maxLength) {
    throw new KiteError(
      'BOUND_EXCEEDED',
      boundMessage ?? `${label} exceeds bound.`,
      boundPath ?? path
    );
  }
  const out: T[] = [];
  const lengthChangedMessage = `${label} length changed during snapshot.`;
  for (let i = 0; i < len; i += 1) {
    // Only untrusted reads sit inside the try: a forged KiteError thrown by a
    // getter or Proxy trap is normalized instead of being rethrown verbatim.
    let lenBefore: unknown;
    let hasIndex = false;
    let item: T | undefined;
    let lenAfter: unknown;
    try {
      lenBefore = arr.length;
      if (lenBefore === len) {
        hasIndex = REFLECT_APPLY(HAS_OWN, arr, [i]);
        if (hasIndex) {
          item = arr[i] as T;
          lenAfter = arr.length;
        }
      }
    } catch {
      throw new KiteError(
        code,
        `${label}[${i}] could not be read.`,
        `${path}.${i}`
      );
    }
    if (lenBefore !== len) {
      throw new KiteError(code, lengthChangedMessage, path);
    }
    if (!hasIndex) {
      throw new KiteError(
        code,
        `${label}[${i}] must not be a sparse hole.`,
        `${path}.${i}`
      );
    }
    if (lenAfter !== len) {
      throw new KiteError(code, lengthChangedMessage, path);
    }
    defineIndex(out, i, item as T);
  }
  return out;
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
      'KITE session input must be a plain object.',
      'input'
    );
  }
  const rawContract = ownField(
    input,
    'contract',
    'KITE_CONTRACT_INVALID',
    'Contract could not be read.',
    'contract'
  );
  const rawRules = ownField(
    input,
    'rules',
    'KITE_RULES_INVALID',
    'Rules could not be read.',
    'rules'
  );
  const rawCompleteness = ownField(
    input,
    'completeness',
    'KITE_RULES_INVALID',
    'Completeness could not be read.',
    'completeness'
  );
  const rawChanges = ownField(
    input,
    'changes',
    'KITE_DELTA_INVALID',
    'Changes could not be read.',
    'changes'
  );
  const rawBounds = ownField(
    input,
    'bounds',
    'BOUND_EXCEEDED',
    'Bounds could not be read.',
    'bounds'
  );
  const rawImage = ownField(
    input,
    'image',
    'KITE_IMAGE_INVALID',
    'Image could not be read.',
    'image'
  );
  const rawGraph = ownField(
    input,
    'graph',
    'KITE_GRAPH_INVALID',
    'Graph could not be read.',
    'graph'
  );

  const contract = parseKiteContract(rawContract);
  const rules = parseKiteRules(rawRules, contract);
  const completeness = parseKiteCompleteness(rawCompleteness, rules);
  const changes = parseKiteChanges(rawChanges, contract);
  const bounds = resolveKiteBounds(rawBounds);
  const image = copyImage(rawImage);
  mountKiteImage(image);
  return {
    image,
    contract,
    rules,
    completeness,
    changes,
    bounds,
    semanticRoot: parseSemanticRoot(rawGraph),
  };
}

const SEMANTIC_ROOT_RE = /^sha256-[0-9a-f]{64}$/;

export async function evaluateKiteSession(
  session: KiteSession,
  options: { question?: string; asOf?: string | null } = {}
): Promise<KiteSessionResult> {
  if (!isPlainRecord(session)) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'KITE session must be a plain object.',
      'session'
    );
  }
  if (!isPlainRecord(options)) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'KITE session options must be a plain object.',
      'options'
    );
  }

  const rawContract = ownField(
    session,
    'contract',
    'KITE_CONTRACT_INVALID',
    'Session contract could not be read.',
    'session.contract'
  );
  if (!isPlainRecord(rawContract)) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Session contract must be a plain object.',
      'session.contract'
    );
  }
  const rawContractFormat = ownField(
    rawContract,
    'format',
    'KITE_CONTRACT_INVALID',
    'Session contract format could not be read.',
    'session.contract.format'
  );
  const rawContractQuestion = ownField(
    rawContract,
    'question',
    'KITE_CONTRACT_INVALID',
    'Session contract question could not be read.',
    'session.contract.question'
  );
  if (
    typeof rawContractQuestion !== 'string' ||
    REFLECT_APPLY(STRING_TRIM, rawContractQuestion, []).length === 0
  ) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Session contract question must be a non-empty string.',
      'session.contract.question'
    );
  }

  const rawQuestion = ownField(
    options,
    'question',
    'KITE_CONTRACT_INVALID',
    'Question option could not be read.',
    'question'
  );
  const question =
    typeof rawQuestion === 'string'
      ? collapseKiteQuestion(rawQuestion)
      : (rawQuestion ?? rawContractQuestion);
  if (question !== rawContractQuestion) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Question does not match the contract.',
      'question'
    );
  }

  const rawAsOf = ownField(
    options,
    'asOf',
    'KITE_CONTRACT_INVALID',
    'asOf option could not be read.',
    'asOf'
  );
  const asOf = parseAsOf(rawAsOf);

  const rawBounds = ownField(
    session,
    'bounds',
    'BOUND_EXCEEDED',
    'Session bounds could not be read.',
    'session.bounds'
  );
  const bounds = resolveKiteBounds(rawBounds);

  const rawObligations = ownField(
    rawContract,
    'obligations',
    'KITE_CONTRACT_INVALID',
    'Session contract obligations could not be read.',
    'session.contract.obligations'
  );
  const rawObligationsList = snapshotDenseArray<unknown>(
    rawObligations,
    'KITE_CONTRACT_INVALID',
    'Session contract obligations',
    'session.contract.obligations',
    bounds.maxRetrievals,
    'Obligation count exceeds the retrieval bound.',
    'bounds.maxRetrievals'
  );

  // Deep-revalidate contract, rules, completeness, and changes into fresh
  // snapshots so tampered sessions never cause raw TypeErrors and no caller
  // getters or Proxies can be re-read after await discoverObligation.
  // Capture each obligation's own fields once before parseKiteContract so
  // single-read anti-TOCTOU holds even if parseKiteContract inspects fields
  // multiple times.
  const snapshottedObligations: unknown[] = [];
  for (let i = 0; i < rawObligationsList.length; i += 1) {
    const rawOb = rawObligationsList[i];
    if (isPlainRecord(rawOb)) {
      const obPath = `session.contract.obligations.${i}`;
      const obSnap = OBJ_CREATE(null) as Record<string, unknown>;
      for (const key of ['id', 'kind', 'term'] as const) {
        const field = readOwnField(
          rawOb,
          key,
          'KITE_CONTRACT_INVALID',
          `Session contract obligation ${i} ${key} could not be read.`,
          `${obPath}.${key}`
        );
        if (field.present) {
          obSnap[key] = field.value;
        }
      }
      defineIndex(snapshottedObligations, i, obSnap);
    } else {
      defineIndex(snapshottedObligations, i, rawOb);
    }
  }

  const semanticRoot = ownField(
    session,
    'semanticRoot',
    'KITE_GRAPH_INVALID',
    'Session semanticRoot could not be read.',
    'session.semanticRoot'
  );
  if (
    semanticRoot !== null &&
    (typeof semanticRoot !== 'string' ||
      !REFLECT_APPLY(REGEXP_TEST, SEMANTIC_ROOT_RE, [semanticRoot]))
  ) {
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      'Session semanticRoot must be a sha256 digest or null.',
      'session.semanticRoot'
    );
  }

  let contract: KiteContract;
  try {
    contract = parseKiteContract({
      format: rawContractFormat,
      question: rawContractQuestion,
      obligations: snapshottedObligations,
    });
  } catch (err) {
    if (err instanceof KiteError) throw err;
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Session contract could not be parsed.',
      'session.contract'
    );
  }

  const rawImage = ownField(
    session,
    'image',
    'KITE_IMAGE_INVALID',
    'Session image could not be read.',
    'session.image'
  );
  const image = copyImage(rawImage);

  const rawRules = ownField(
    session,
    'rules',
    'KITE_RULES_INVALID',
    'Session rules could not be read.',
    'session.rules'
  );
  if (!isPlainRecord(rawRules)) {
    throw new KiteError(
      'KITE_RULES_INVALID',
      'Session rules must be a plain object.',
      'session.rules'
    );
  }
  let rules: KiteRules;
  try {
    rules = parseKiteRules(rawRules, contract);
  } catch (err) {
    if (err instanceof KiteError) throw err;
    throw new KiteError(
      'KITE_RULES_INVALID',
      'Session rules could not be parsed.',
      'session.rules'
    );
  }

  const rawCompleteness = ownField(
    session,
    'completeness',
    'KITE_RULES_INVALID',
    'Session completeness could not be read.',
    'session.completeness'
  );
  if (!isPlainRecord(rawCompleteness)) {
    throw new KiteError(
      'KITE_RULES_INVALID',
      'Session completeness must be a plain object.',
      'session.completeness'
    );
  }
  let completeness: KiteCompleteness;
  try {
    completeness = parseKiteCompleteness(rawCompleteness, rules);
  } catch (err) {
    if (err instanceof KiteError) throw err;
    throw new KiteError(
      'KITE_RULES_INVALID',
      'Session completeness could not be parsed.',
      'session.completeness'
    );
  }

  const rawChangesObj = ownField(
    session,
    'changes',
    'KITE_DELTA_INVALID',
    'Session changes could not be read.',
    'session.changes'
  );
  if (!isPlainRecord(rawChangesObj)) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Session changes must be a plain object.',
      'session.changes'
    );
  }
  let changesSet: KiteChangeSet;
  try {
    changesSet = parseKiteChanges(rawChangesObj, contract);
  } catch (err) {
    if (err instanceof KiteError) throw err;
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Session changes could not be parsed.',
      'session.changes'
    );
  }

  const mounted = mountKiteImage(image);
  const objectCount = mounted.v5?.objects.length ?? mounted.byId.size;
  if (objectCount > bounds.maxGraphNodes) {
    throw new KiteError(
      'BOUND_EXCEEDED',
      'Image object count exceeds maxGraphNodes.',
      'bounds.maxGraphNodes'
    );
  }

  const met: KiteObligationResult[] = [];
  const unmet: KiteObligationResult[] = [];
  const retrievals: KiteRetrieval[] = [];
  const obligations: KiteWorldObligation[] = [];
  let metIdx = 0;
  let unmetIdx = 0;
  let retrievalIdx = 0;
  for (let i = 0; i < contract.obligations.length; i += 1) {
    const obligation = contract.obligations[i];
    const found = await discoverObligation(mounted, obligation);
    const row: KiteObligationResult = {
      id: obligation.id,
      kind: obligation.kind,
      hitIds: found.hitIds,
    };
    defineIndex(obligations, i, {
      id: obligation.id,
      kind: obligation.kind,
      met: found.hitIds.length > 0,
      hitIds: found.hitIds,
      sources: found.sources,
    });
    if (found.hitIds.length > 0) {
      defineIndex(met, metIdx, row);
      metIdx += 1;
      continue;
    }
    defineIndex(unmet, unmetIdx, { id: row.id, kind: row.kind, hitIds: [] });
    unmetIdx += 1;
    defineIndex(retrievals, retrievalIdx, found.retrieval);
    retrievalIdx += 1;
  }

  const world: KiteWorld = {
    format: KITE_WORLD_FORMAT,
    question: contract.question,
    asOf,
    stateRoot: mounted.image.stateRoot,
    semanticRoot,
    obligations,
    rules,
    completeness,
    changes: changesSet.changes,
    bounds,
  };
  const derivation = deriveKiteWorld(world);
  const dependencies = dependenciesFromDerivation(derivation);

  let witness: { changeIds: string[] } | null = null;
  if (derivation.witness) {
    const changeIds: string[] = [];
    for (let i = 0; i < derivation.witness.length; i += 1) {
      defineIndex(changeIds, i, derivation.witness[i]);
    }
    witness = { changeIds };
  }

  const result: KiteSessionResult = {
    format: KITE_RESULT_FORMAT,
    verdict: derivation.verdict,
    question: contract.question,
    asOf,
    stateRoot: world.stateRoot,
    semanticRoot: world.semanticRoot,
    met,
    unmet,
    retrievals,
    worldsChecked: derivation.worldsChecked,
    agrees: derivation.agrees,
    witness,
    bounds: {
      ...bounds,
      variantsChecked: derivation.variantsChecked,
      counterfactualChanges: derivation.counterfactualChanges,
    },
    certificate: null,
    dependencies,
  };
  result.certificate = certificateFromResult(result, derivation);
  return result;
}
