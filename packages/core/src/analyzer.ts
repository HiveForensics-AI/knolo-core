import { getTextEncoder } from './utils/utf8.js';
import { sha256Hex } from './utils/sha256.js';

export const MULTILINGUAL_V2_ID = 'knolo-analyzer/multilingual-general-v2';

export type AnalyzerProfile = {
  id:
    | 'knolo-analyzer/en-technical-v1'
    | 'knolo-analyzer/code-typescript-v1'
    | 'knolo-analyzer/multilingual-general-v1'
    | typeof MULTILINGUAL_V2_ID;
  version: 1 | 2;
  unicode: 'nfkd-diacritic-fold' | 'nfkc-optional-mark-fold';
  identifier:
    | 'split-punctuation-preserve-hyphen'
    | 'split-punctuation-preserve-hyphen-unspaced-pairs';
  exactToken: boolean;
  pathTokens: boolean;
};

export const ANALYZER_PROFILES: Readonly<
  Record<AnalyzerProfile['id'], Readonly<AnalyzerProfile>>
> = Object.freeze({
  'knolo-analyzer/en-technical-v1': Object.freeze({
    id: 'knolo-analyzer/en-technical-v1',
    version: 1,
    unicode: 'nfkd-diacritic-fold',
    identifier: 'split-punctuation-preserve-hyphen',
    exactToken: true,
    pathTokens: true,
  }),
  'knolo-analyzer/code-typescript-v1': Object.freeze({
    id: 'knolo-analyzer/code-typescript-v1',
    version: 1,
    unicode: 'nfkd-diacritic-fold',
    identifier: 'split-punctuation-preserve-hyphen',
    exactToken: true,
    pathTokens: true,
  }),
  'knolo-analyzer/multilingual-general-v1': Object.freeze({
    id: 'knolo-analyzer/multilingual-general-v1',
    version: 1,
    unicode: 'nfkd-diacritic-fold',
    identifier: 'split-punctuation-preserve-hyphen',
    exactToken: true,
    pathTokens: true,
  }),
  [MULTILINGUAL_V2_ID]: Object.freeze({
    id: MULTILINGUAL_V2_ID,
    version: 2,
    unicode: 'nfkc-optional-mark-fold',
    identifier: 'split-punctuation-preserve-hyphen-unspaced-pairs',
    exactToken: true,
    pathTokens: true,
  }),
});

const DEFAULT_ANALYZER_ID: AnalyzerProfile['id'] =
  'knolo-analyzer/en-technical-v1';
const ANALYZER_PROFILE_KEYS = [
  'id',
  'version',
  'unicode',
  'identifier',
  'exactToken',
  'pathTokens',
] as const;
const ANALYZER_PROFILE_KEY_SET: ReadonlySet<string> = new Set<string>(
  ANALYZER_PROFILE_KEYS
);

const NOOP = (): void => {};
const OBJECT_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const FINALIZATION_REGISTRY_PROBE: object = {};
const REGEXP_EXEC = RegExp.prototype.exec;
const PROMISE_THEN = Promise.prototype.then;
const ARRAY_BUFFER_BYTE_LENGTH_PROBE = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH_PROBE = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG_PROBE = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;

function hasExoticBrand(value: object): boolean {
  if (Object.prototype.hasOwnProperty.call(value, Symbol.toStringTag))
    return true;
  if (typeof ERROR_IS_ERROR === 'function') {
    if (ERROR_IS_ERROR(value)) return true;
  } else {
    try {
      if (OBJECT_TO_STRING.call(value) === '[object Error]') return true;
    } catch {
      return true;
    }
  }
  try {
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  if (TYPED_ARRAY_TAG_PROBE) {
    try {
      if (TYPED_ARRAY_TAG_PROBE.call(value) !== undefined) return true;
    } catch {
      // Non-TypedArray throws or returns undefined.
    }
  }
  try {
    DATE_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Date */
  }
  try {
    MAP_HAS.call(value, undefined);
    return true;
  } catch {
    /* not Map */
  }
  try {
    SET_HAS.call(value, undefined);
    return true;
  } catch {
    /* not Set */
  }
  try {
    WEAK_MAP_HAS.call(value, value);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    WEAK_SET_HAS.call(value, value);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    REGEXP_EXEC.call(value, '');
    return true;
  } catch {
    /* not RegExp */
  }
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return true;
  } catch {
    /* not Promise */
  }
  if (ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (DATA_VIEW_BYTE_LENGTH_PROBE) {
    try {
      DATA_VIEW_BYTE_LENGTH_PROBE.call(value);
      return true;
    } catch {
      /* not DataView */
    }
  }
  try {
    BOOLEAN_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Boolean */
  }
  try {
    NUMBER_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Number */
  }
  try {
    STRING_VALUE_OF.call(value);
    return true;
  } catch {
    /* not String */
  }
  try {
    SYMBOL_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Symbol */
  }
  if (BIGINT_VALUE_OF) {
    try {
      BIGINT_VALUE_OF.call(value);
      return true;
    } catch {
      /* not BigInt */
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
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

export function resolveAnalyzerProfile(
  id?: AnalyzerProfile['id']
): AnalyzerProfile {
  const resolvedId = id === undefined ? DEFAULT_ANALYZER_ID : id;
  if (
    typeof resolvedId !== 'string' ||
    !Object.prototype.hasOwnProperty.call(ANALYZER_PROFILES, resolvedId)
  ) {
    const label =
      typeof resolvedId === 'string'
        ? resolvedId
        : resolvedId === null
          ? 'null'
          : typeof resolvedId;
    throw new Error(`Unknown analyzer profile: ${label}.`);
  }
  return { ...ANALYZER_PROFILES[resolvedId as AnalyzerProfile['id']] };
}

export function analyzerProfileDigest(profile: AnalyzerProfile): string {
  if (!isPlainObject(profile)) {
    throw new Error('Invalid analyzer profile.');
  }
  const keys = Object.keys(profile);
  if (
    keys.length !== ANALYZER_PROFILE_KEYS.length ||
    !keys.every((key) => ANALYZER_PROFILE_KEY_SET.has(key))
  ) {
    throw new Error('Invalid analyzer profile.');
  }
  const id = profile.id;
  const version = profile.version;
  const unicode = profile.unicode;
  const identifier = profile.identifier;
  const exactToken = profile.exactToken;
  const pathTokens = profile.pathTokens;
  if (
    typeof id !== 'string' ||
    !Object.prototype.hasOwnProperty.call(ANALYZER_PROFILES, id) ||
    version !== ANALYZER_PROFILES[id].version ||
    unicode !== ANALYZER_PROFILES[id].unicode ||
    identifier !== ANALYZER_PROFILES[id].identifier ||
    typeof exactToken !== 'boolean' ||
    typeof pathTokens !== 'boolean'
  ) {
    throw new Error('Invalid analyzer profile.');
  }
  const canonical: AnalyzerProfile = {
    id: id as AnalyzerProfile['id'],
    version,
    unicode,
    identifier,
    exactToken,
    pathTokens,
  };
  return `sha256-${sha256Hex(getTextEncoder().encode(JSON.stringify(canonical)))}`;
}
