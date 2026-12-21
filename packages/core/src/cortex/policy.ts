import { CortexError } from './errors.js';
import type { CortexPolicyV1 } from './types.js';

const hasOwn = Object.prototype.hasOwnProperty;
const objectPrototype = Object.prototype;
const objectToString = Object.prototype.toString;
const objectCreate = Object.create;
const getPrototypeOf = Object.getPrototypeOf;
const stringCharCodeAt = String.prototype.charCodeAt;
const stringSlice = String.prototype.slice;
const arrayIsArray = Array.isArray;
const arrayBufferIsView = ArrayBuffer.isView;
const reflectApply = Reflect.apply;
const reflectOwnKeys = Reflect.ownKeys;
const getOwnPropertyDescriptor = Reflect.getOwnPropertyDescriptor;
const isSafeInteger = Number.isSafeInteger;
const objectIs = Object.is;
const symbolToStringTag = Symbol.toStringTag;

const dateGetTime = Date.prototype.getTime;
const regExpDotAllGet = getOwnPropertyDescriptor(
  RegExp.prototype,
  'dotAll'
)?.get;
const mapSizeGet = getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const setSizeGet = getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const weakMapHas = WeakMap.prototype.has;
const weakSetHas = WeakSet.prototype.has;
const arrayBufferByteLengthGet = getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const sharedArrayBufferByteLengthGet =
  typeof SharedArrayBuffer === 'function'
    ? getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
    : undefined;
const numberValueOf = Number.prototype.valueOf;
const stringValueOf = String.prototype.valueOf;
const booleanValueOf = Boolean.prototype.valueOf;
const bigIntValueOf = BigInt.prototype.valueOf;
const symbolValueOf = Symbol.prototype.valueOf;
const weakRefDeref =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const urlHrefGet =
  typeof URL === 'function'
    ? getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const urlSearchParamsHas =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;
const errorIsError: ((value: unknown) => boolean) | undefined =
  typeof (Error as unknown as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;

const BRAND_PROBE = Object.freeze({});

const BUILTIN_PROTOTYPES: readonly object[] = Object.freeze(
  [
    Array.prototype,
    Function.prototype,
    Date.prototype,
    RegExp.prototype,
    Map.prototype,
    Set.prototype,
    WeakMap.prototype,
    WeakSet.prototype,
    Error.prototype,
    Promise.prototype,
    ArrayBuffer.prototype,
    DataView.prototype,
    getPrototypeOf(Uint8Array.prototype),
    Number.prototype,
    String.prototype,
    Boolean.prototype,
    BigInt.prototype,
    Symbol.prototype,
    typeof SharedArrayBuffer === 'function'
      ? SharedArrayBuffer.prototype
      : null,
    typeof WeakRef === 'function' ? WeakRef.prototype : null,
    typeof FinalizationRegistry === 'function'
      ? FinalizationRegistry.prototype
      : null,
    typeof URL === 'function' ? URL.prototype : null,
    typeof URLSearchParams === 'function' ? URLSearchParams.prototype : null,
  ].filter(
    (proto): proto is object =>
      proto !== null &&
      (typeof proto === 'object' || typeof proto === 'function')
  )
);

const MAX_PROTO_CHAIN_DEPTH = 32;
const MAX_RAW_QUESTION_CHARS = 65_536;

export const CORTEX_LIMITS = Object.freeze({
  maxRounds: 8,
  maxCandidatesPerRound: 200,
  maxEvidenceInAnswer: 32,
  maxQuestionChars: 4000,
  excerptChars: 500,
  maxAnswerChars: 8000,
  maxReasonChars: 500,
} as const);

export const CORTEX_DEFAULT_POLICY: Readonly<CortexPolicyV1> = Object.freeze({
  maxRounds: 4,
  maxCandidatesPerRound: 80,
  maxEvidenceInAnswer: 12,
  requireCitations: true,
  allowSemanticRerank: false,
  allowAbstain: true,
});

const ALLOWED_POLICY_KEYS_LIST = Object.freeze([
  'maxRounds',
  'maxCandidatesPerRound',
  'maxEvidenceInAnswer',
  'requireCitations',
  'allowSemanticRerank',
  'allowAbstain',
] as const);

const ALLOWED_POLICY_KEY_MAP: Record<string, true> = objectCreate(null);
for (let i = 0; i < ALLOWED_POLICY_KEYS_LIST.length; i += 1) {
  ALLOWED_POLICY_KEY_MAP[ALLOWED_POLICY_KEYS_LIST[i]] = true;
}

function probeBrand(fn: (() => unknown) | undefined, value: object): boolean {
  if (!fn) {
    return false;
  }
  try {
    reflectApply(fn, value, []);
    return true;
  } catch {
    return false;
  }
}

function hasReadOnlySlotBrand(value: object): boolean {
  if (
    probeBrand(dateGetTime, value) ||
    probeBrand(mapSizeGet, value) ||
    probeBrand(setSizeGet, value) ||
    probeBrand(arrayBufferByteLengthGet, value) ||
    probeBrand(sharedArrayBufferByteLengthGet, value) ||
    probeBrand(numberValueOf, value) ||
    probeBrand(stringValueOf, value) ||
    probeBrand(booleanValueOf, value) ||
    probeBrand(bigIntValueOf, value) ||
    probeBrand(symbolValueOf, value) ||
    probeBrand(weakRefDeref, value) ||
    probeBrand(urlHrefGet, value)
  ) {
    return true;
  }
  if (regExpDotAllGet) {
    try {
      if (typeof reflectApply(regExpDotAllGet, value, []) === 'boolean') {
        return true;
      }
    } catch {
      // Not a RegExp
    }
  }
  try {
    reflectApply(weakMapHas, value, [BRAND_PROBE]);
    return true;
  } catch {
    // Not a WeakMap
  }
  try {
    reflectApply(weakSetHas, value, [BRAND_PROBE]);
    return true;
  } catch {
    // Not a WeakSet
  }
  if (urlSearchParamsHas) {
    try {
      reflectApply(urlSearchParamsHas, value, ['']);
      return true;
    } catch {
      // Not a URLSearchParams
    }
  }
  return false;
}

function findOwnDescriptorInChain(
  lookupChain: readonly object[],
  startIndex: number,
  key: string | symbol
): {
  found: boolean;
  desc: PropertyDescriptor | undefined;
  owner: object | null;
} {
  for (let i = startIndex; i < lookupChain.length; i += 1) {
    const current = lookupChain[i];
    const desc = getOwnPropertyDescriptor(current, key);
    if (desc !== undefined) {
      return { found: true, desc, owner: current };
    }
  }
  return { found: false, desc: undefined, owner: null };
}

/**
 * Side-effect-free built-in brand check using only the already-captured
 * prototype chain (never invokes Symbol.toStringTag getters, never invokes
 * Promise.prototype.then or Symbol.species, and avoids exception-driven probes
 * on ordinary same-realm plain objects).
 *
 * Fast path (ordinary plain object with Object.prototype and no
 * Symbol.toStringTag): zero exceptions thrown.
 * Slow path (non-Object.prototype objects, or any object when
 * Symbol.toStringTag is present on the prototype chain—including polluted
 * Object.prototype[Symbol.toStringTag]): read-only internal-slot checks for
 * non-Promise built-ins.
 *
 * Note: Core is runtime-agnostic (no node:* imports). Prototype-stripped
 * Promises have no side-effect-free pure-JS brand predicate and require a
 * host-side predicate where exact identification is needed. Likewise, on the
 * unpolluted fast path, skipping exception-driven slot probes on ordinary
 * Object.prototype instances leaves Object.prototype-reassigned ES6+
 * tag-branded built-ins (Map, Set, WeakMap, WeakSet, ArrayBuffer,
 * SharedArrayBuffer, WeakRef, URL, URLSearchParams) in the same host-boundary
 * category as prototype-stripped Promises (safe because
 * assertAndSnapshotPolicyObject copies only own enumerable data properties into
 * a fresh null-prototype snapshot). When Error.isError is absent and
 * Object.prototype[Symbol.toStringTag] is polluted with a string,
 * Object.prototype.toString is inconclusive and skipped to avoid DoS on valid
 * policies, while read-only slot probes still reject Date, RegExp, Map, Set,
 * and boxed primitives.
 */
/**
 * Scans every prototype in the captured chain (not only the first owner of
 * Symbol.toStringTag) for an own string data Symbol.toStringTag other than
 * 'Object'. This prevents a subclass or intermediate prototype from shadowing
 * an inherited built-in brand (for example `class X extends Intl.NumberFormat`
 * with `X.prototype[Symbol.toStringTag] = 'Object'`, same-realm or
 * cross-realm). Own tags on the inspected instance itself and on the
 * same-realm Object.prototype are ignored. Accessors are never invoked.
 */
function hasMaskedInheritedBuiltInTag(
  lookupChain: readonly object[],
  index: number
): boolean {
  const start = lookupChain[0];
  for (let i = index; i < lookupChain.length; i += 1) {
    const current = lookupChain[i];
    if (current === start || current === objectPrototype) {
      continue;
    }
    const desc = getOwnPropertyDescriptor(current, symbolToStringTag);
    if (
      desc !== undefined &&
      reflectApply(hasOwn, desc, ['value']) &&
      typeof desc.value === 'string' &&
      desc.value !== 'Object'
    ) {
      return true;
    }
  }
  return false;
}

function hasPassiveBuiltInBrand(
  lookupChain: readonly object[],
  index: number,
  isPlainObjectProto: boolean
): boolean {
  const value = lookupChain[index];
  if (arrayIsArray(value) || arrayBufferIsView(value)) {
    return true;
  }
  if (errorIsError && errorIsError(value)) {
    return true;
  }
  if (hasMaskedInheritedBuiltInTag(lookupChain, index)) {
    return true;
  }
  const tagLookup = findOwnDescriptorInChain(
    lookupChain,
    index,
    symbolToStringTag
  );
  if (!tagLookup.found) {
    if (reflectApply(objectToString, value, []) !== '[object Object]') {
      return true;
    }
    // Ordinary same-realm plain object ({ ... }) with no Symbol.toStringTag:
    // skip exception-driven slow-path slot probes for fast common-case resolution.
    if (isPlainObjectProto) {
      return false;
    }
    return hasReadOnlySlotBrand(value);
  }
  const desc = tagLookup.desc;
  if (desc === undefined || !reflectApply(hasOwn, desc, ['value'])) {
    // Accessor Symbol.toStringTag: never invoke it.
    return hasReadOnlySlotBrand(value);
  }
  if (typeof desc.value !== 'string') {
    if (reflectApply(objectToString, value, []) !== '[object Object]') {
      return true;
    }
    return hasReadOnlySlotBrand(value);
  }
  if (
    tagLookup.owner !== value &&
    tagLookup.owner !== objectPrototype &&
    desc.value !== 'Object'
  ) {
    return true;
  }
  return hasReadOnlySlotBrand(value);
}

function isKnownBuiltInPrototype(proto: object): boolean {
  for (let i = 0; i < BUILTIN_PROTOTYPES.length; i += 1) {
    if (BUILTIN_PROTOTYPES[i] === proto) {
      return true;
    }
  }
  return false;
}

function isBuiltInNonRecord(value: object): boolean {
  // Pass 1: identity checks on the prototype chain (no user code, no getters),
  // capturing the chain once so pass 2 never re-invokes getPrototypeOf.
  if (isKnownBuiltInPrototype(value)) {
    return true;
  }
  const lookupChain: object[] = [value];
  let proto = getPrototypeOf(value) as object | null;
  const isPlainObjectProto = proto === objectPrototype;
  while (proto !== null && proto !== objectPrototype) {
    if (
      lookupChain.length > MAX_PROTO_CHAIN_DEPTH ||
      isKnownBuiltInPrototype(proto)
    ) {
      return true;
    }
    lookupChain[lookupChain.length] = proto;
    proto = getPrototypeOf(proto) as object | null;
  }
  const brandCheckCount = lookupChain.length;
  if (proto === objectPrototype) {
    lookupChain[lookupChain.length] = objectPrototype;
  }
  // Pass 2: passive brand checks using only the already-captured prototype chain.
  for (let i = 0; i < brandCheckCount; i += 1) {
    if (hasPassiveBuiltInBrand(lookupChain, i, isPlainObjectProto && i === 0)) {
      return true;
    }
  }
  return false;
}

function assertAndSnapshotPolicyObject(
  value: unknown
): Record<string, unknown> {
  if (!value || typeof value !== 'object') {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'Policy must be an object.',
      'policy'
    );
  }

  const record = value as Record<string, unknown>;
  let rejectAsNonRecord: boolean;
  try {
    rejectAsNonRecord = arrayIsArray(record) || isBuiltInNonRecord(record);
  } catch {
    rejectAsNonRecord = true;
  }
  if (rejectAsNonRecord) {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'Policy must be an object.',
      'policy'
    );
  }

  let ownKeys: Array<string | symbol> | undefined;
  try {
    ownKeys = reflectOwnKeys(record);
  } catch {
    ownKeys = undefined;
  }
  if (ownKeys === undefined) {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'Policy must be an object.',
      'policy'
    );
  }

  const snapshot = objectCreate(null) as Record<string, unknown>;
  for (let i = 0; i < ownKeys.length; i += 1) {
    const key = ownKeys[i];
    if (typeof key !== 'string') {
      throw new CortexError(
        'CORTEX_POLICY_INVALID',
        'Unknown symbol policy field.',
        'policy'
      );
    }
    if (!ALLOWED_POLICY_KEY_MAP[key]) {
      throw new CortexError(
        'CORTEX_POLICY_INVALID',
        `Unknown policy field: ${key}.`,
        key
      );
    }
    let desc: PropertyDescriptor | undefined;
    try {
      desc = getOwnPropertyDescriptor(record, key);
    } catch {
      throw new CortexError(
        'CORTEX_POLICY_INVALID',
        `Unable to read policy field: ${key}.`,
        key
      );
    }
    if (
      desc === undefined ||
      !reflectApply(hasOwn, desc, ['enumerable']) ||
      desc.enumerable !== true ||
      reflectApply(hasOwn, desc, ['get']) ||
      reflectApply(hasOwn, desc, ['set']) ||
      !reflectApply(hasOwn, desc, ['value'])
    ) {
      throw new CortexError(
        'CORTEX_POLICY_INVALID',
        `Policy field ${key} must be an enumerable data property.`,
        key
      );
    }
    snapshot[key] = desc.value;
  }

  // Probe every allowed key directly so a Proxy hiding keys from ownKeys cannot silently fall back to defaults.
  for (let i = 0; i < ALLOWED_POLICY_KEYS_LIST.length; i += 1) {
    const key = ALLOWED_POLICY_KEYS_LIST[i];
    if (reflectApply(hasOwn, snapshot, [key])) {
      continue;
    }
    let hiddenDesc: PropertyDescriptor | undefined;
    try {
      hiddenDesc = getOwnPropertyDescriptor(record, key);
    } catch {
      throw new CortexError(
        'CORTEX_POLICY_INVALID',
        `Unable to read policy field: ${key}.`,
        key
      );
    }
    if (hiddenDesc !== undefined) {
      throw new CortexError(
        'CORTEX_POLICY_INVALID',
        `Hidden policy field: ${key}.`,
        key
      );
    }
  }

  return snapshot;
}

function ownFieldOrDefault<K extends keyof CortexPolicyV1>(
  snapshot: Record<string, unknown>,
  key: K
): unknown {
  const value = snapshot[key];
  return value !== undefined ? value : CORTEX_DEFAULT_POLICY[key];
}

function validatePolicySnapshot(
  snapshot: Record<string, unknown>
): CortexPolicyV1 {
  const maxRounds = snapshot['maxRounds'] as number;
  const maxCandidatesPerRound = snapshot['maxCandidatesPerRound'] as number;
  const maxEvidenceInAnswer = snapshot['maxEvidenceInAnswer'] as number;
  const requireCitations = snapshot['requireCitations'] as boolean;
  const allowSemanticRerank = snapshot['allowSemanticRerank'] as boolean;
  const allowAbstain = snapshot['allowAbstain'] as boolean;
  assertInteger(maxRounds, 1, CORTEX_LIMITS.maxRounds, 'maxRounds');
  assertInteger(
    maxCandidatesPerRound,
    1,
    CORTEX_LIMITS.maxCandidatesPerRound,
    'maxCandidatesPerRound'
  );
  assertInteger(
    maxEvidenceInAnswer,
    1,
    CORTEX_LIMITS.maxEvidenceInAnswer,
    'maxEvidenceInAnswer'
  );
  assertBoolean(requireCitations, 'requireCitations');
  assertBoolean(allowSemanticRerank, 'allowSemanticRerank');
  assertBoolean(allowAbstain, 'allowAbstain');
  return {
    maxRounds,
    maxCandidatesPerRound,
    maxEvidenceInAnswer,
    requireCitations,
    allowSemanticRerank,
    allowAbstain,
  };
}

export function resolveCortexPolicy(
  input: Partial<CortexPolicyV1> = {}
): CortexPolicyV1 {
  const snapshot = assertAndSnapshotPolicyObject(input);
  const resolved = objectCreate(null) as Record<string, unknown>;
  resolved['maxRounds'] = ownFieldOrDefault(snapshot, 'maxRounds');
  resolved['maxCandidatesPerRound'] = ownFieldOrDefault(
    snapshot,
    'maxCandidatesPerRound'
  );
  resolved['maxEvidenceInAnswer'] = ownFieldOrDefault(
    snapshot,
    'maxEvidenceInAnswer'
  );
  resolved['requireCitations'] = ownFieldOrDefault(
    snapshot,
    'requireCitations'
  );
  resolved['allowSemanticRerank'] = ownFieldOrDefault(
    snapshot,
    'allowSemanticRerank'
  );
  resolved['allowAbstain'] = ownFieldOrDefault(snapshot, 'allowAbstain');
  return validatePolicySnapshot(resolved);
}

export function validateCortexPolicy(policy: CortexPolicyV1): CortexPolicyV1 {
  const snapshot = assertAndSnapshotPolicyObject(policy);
  return validatePolicySnapshot(snapshot);
}

function isEcmaWhitespaceCode(code: number): boolean {
  return (
    code === 0x0020 ||
    (code >= 0x0009 && code <= 0x000d) ||
    code === 0x00a0 ||
    code === 0x1680 ||
    (code >= 0x2000 && code <= 0x200a) ||
    code === 0x2028 ||
    code === 0x2029 ||
    code === 0x202f ||
    code === 0x205f ||
    code === 0x3000 ||
    code === 0xfeff
  );
}

function collapseUnicodeWhitespace(value: string): string {
  const len = value.length;
  let out = '';
  let tokenStart = -1;
  for (let i = 0; i < len; i += 1) {
    const code = reflectApply(stringCharCodeAt, value, [i]);
    if (isEcmaWhitespaceCode(code)) {
      if (tokenStart !== -1) {
        if (out.length > 0) {
          out += ' ';
        }
        out += reflectApply(stringSlice, value, [tokenStart, i]);
        tokenStart = -1;
      }
    } else if (tokenStart === -1) {
      tokenStart = i;
    }
  }
  if (tokenStart !== -1) {
    if (out.length > 0) {
      out += ' ';
    }
    out += reflectApply(stringSlice, value, [tokenStart, len]);
  }
  return out;
}

export function normalizeCortexQuestion(question: string): string {
  if (typeof question !== 'string') {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'Question must be a string.',
      'question'
    );
  }
  if (question.length > MAX_RAW_QUESTION_CHARS) {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      `Question exceeds ${MAX_RAW_QUESTION_CHARS} raw characters.`,
      'question'
    );
  }
  const normalized = collapseUnicodeWhitespace(question);
  if (!normalized)
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'Question is empty.',
      'question'
    );
  if (normalized.length > CORTEX_LIMITS.maxQuestionChars) {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'Question exceeds 4000 characters.',
      'question'
    );
  }
  return normalized;
}

function assertInteger(
  value: number,
  min: number,
  max: number,
  path: string
): void {
  if (
    typeof value !== 'number' ||
    !isSafeInteger(value) ||
    objectIs(value, -0) ||
    value < min ||
    value > max
  ) {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      `${path} must be an integer from ${min} to ${max}.`,
      path
    );
  }
}

function assertBoolean(value: boolean, path: string): void {
  if (typeof value !== 'boolean') {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      `${path} must be a boolean.`,
      path
    );
  }
}
