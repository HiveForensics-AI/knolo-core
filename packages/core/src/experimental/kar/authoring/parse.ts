import { getTextEncoder } from '../../../utils/utf8.js';
import { CEG_LIMITS, type CegLimits } from './constants.js';
import { diagnostic, type CegDiagnostic } from './diagnostics.js';
import { parseJsonText } from './json.js';
import { interpretCegSource, type InterpretedSource } from './model.js';
import { parseYamlSubset } from './yaml.js';

type AuthoringDocumentParse =
  | { ok: true; value: unknown }
  | { ok: false; diagnostics: CegDiagnostic[] };

const DEFAULT_LIMITS: Readonly<CegLimits> = Object.freeze({ ...CEG_LIMITS });
const LIMIT_KEYS = Object.keys(DEFAULT_LIMITS) as Array<keyof CegLimits>;
const LIMIT_KEY_SET: ReadonlySet<string> = new Set<string>(LIMIT_KEYS);

// Captured at module load so prototype mutations or spoofed tags cannot
// disguise exotic built-ins or prototype-stripped Error instances as plain limits.
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;
const ERROR_IS_ERROR = (Error as { isError?: (value: unknown) => boolean }).isError;
const STRUCTURED_CLONE = typeof structuredClone === 'function' ? structuredClone : undefined;
const DATE_GET_TIME = Date.prototype.getTime;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_REF_DEREF = typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const PROMISE_THEN = Promise.prototype.then;
const NOOP = (): void => {};
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(RegExp.prototype, 'source')?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength',
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
    : undefined;
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag,
)?.get;
const DATA_VIEW_BUFFER = Object.getOwnPropertyDescriptor(DataView.prototype, 'buffer')?.get;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF = typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const WEAK_PROBE: object = {};

const BUILTIN_BRAND_CALLS: Array<[Function, unknown[]]> = [
  [DATE_GET_TIME, []],
  [WEAK_MAP_HAS, [WEAK_PROBE]],
  [WEAK_SET_HAS, [WEAK_PROBE]],
  [PROMISE_THEN, [NOOP, NOOP]],
  [STRING_VALUE_OF, []],
  [NUMBER_VALUE_OF, []],
  [BOOLEAN_VALUE_OF, []],
  [SYMBOL_VALUE_OF, []],
];

if (WEAK_REF_DEREF) BUILTIN_BRAND_CALLS.push([WEAK_REF_DEREF, []]);
if (FINALIZATION_REGISTRY_UNREGISTER) {
  BUILTIN_BRAND_CALLS.push([FINALIZATION_REGISTRY_UNREGISTER, [WEAK_PROBE]]);
}
if (BIGINT_VALUE_OF) BUILTIN_BRAND_CALLS.push([BIGINT_VALUE_OF, []]);

const BUILTIN_BRAND_GETTERS: Array<(() => unknown) | undefined> = [
  MAP_SIZE,
  SET_SIZE,
  REGEXP_SOURCE,
  ARRAY_BUFFER_BYTE_LENGTH,
  SHARED_ARRAY_BUFFER_BYTE_LENGTH,
  DATA_VIEW_BUFFER,
];

function hasErrorBrand(value: object): boolean {
  if (ERROR_IS_ERROR?.(value) || value instanceof Error) return true;
  if (REFLECT_APPLY(OBJ_TO_STRING, value, []) === '[object Error]') return true;
  // On Node 20/22 where Error.isError is absent, only fall back to
  // structuredClone when own Symbol.toStringTag could mask an Error brand so
  // ordinary objects with getters are never cloned.
  if (
    !ERROR_IS_ERROR &&
    STRUCTURED_CLONE &&
    Object.prototype.hasOwnProperty.call(value, Symbol.toStringTag)
  ) {
    try {
      return STRUCTURED_CLONE(value) instanceof Error;
    } catch {
      return false;
    }
  }
  return false;
}

function hasBuiltinBrand(value: object): boolean {
  if (hasErrorBrand(value)) return true;
  for (const [fn, args] of BUILTIN_BRAND_CALLS) {
    try {
      REFLECT_APPLY(fn, value, args);
      return true;
    } catch {
      // not this built-in slot
    }
  }
  for (const getter of BUILTIN_BRAND_GETTERS) {
    if (!getter) continue;
    try {
      REFLECT_APPLY(getter, value, []);
      return true;
    } catch {
      // not this built-in slot
    }
  }
  if (TYPED_ARRAY_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TAG, value, []) !== undefined) return true;
    } catch {
      // not a TypedArray
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') return false;
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

function sanitizeLimits(
  limits: Partial<CegLimits> | undefined,
): { ok: true; value: CegLimits } | { ok: false; diagnostics: CegDiagnostic[] } {
  if (limits === undefined) return { ok: true, value: { ...DEFAULT_LIMITS } };
  if (!isPlainRecord(limits)) {
    return {
      ok: false,
      diagnostics: [diagnostic('error', 'CEG_LIMIT_INVALID', '', 'CEG limits must be a plain object.')],
    };
  }
  const resolved: CegLimits = { ...DEFAULT_LIMITS };
  let keys: Array<string | symbol>;
  try {
    keys = Reflect.ownKeys(limits);
  } catch {
    return {
      ok: false,
      diagnostics: [
        diagnostic('error', 'CEG_LIMIT_INVALID', '', 'CEG limits threw while enumerating keys.'),
      ],
    };
  }
  for (const key of keys) {
    if (typeof key !== 'string' || !LIMIT_KEY_SET.has(key)) {
      const label = typeof key === 'string' ? key : String(key);
      return {
        ok: false,
        diagnostics: [
          diagnostic('error', 'CEG_LIMIT_INVALID', label, `Unknown CEG limit "${label}".`),
        ],
      };
    }
    const limitKey = key as keyof CegLimits;
    let raw: unknown;
    try {
      raw = limits[limitKey];
    } catch {
      return {
        ok: false,
        diagnostics: [
          diagnostic('error', 'CEG_LIMIT_INVALID', key, `CEG limit "${key}" threw while reading.`),
        ],
      };
    }
    if (raw === undefined) continue;
    if (
      typeof raw !== 'number' ||
      !Number.isSafeInteger(raw) ||
      raw < 0 ||
      Object.is(raw, -0)
    ) {
      return {
        ok: false,
        diagnostics: [
          diagnostic(
            'error',
            'CEG_LIMIT_INVALID',
            key,
            `CEG limit "${key}" must be a non-negative safe integer.`,
          ),
        ],
      };
    }
    resolved[limitKey] = raw;
  }
  return { ok: true, value: resolved };
}

function parseAuthoringDocumentWithLimits(
  text: string,
  resolved: CegLimits,
): AuthoringDocumentParse {
  if (typeof text !== 'string') {
    return {
      ok: false,
      diagnostics: [diagnostic('error', 'CEG_PARSE', '', 'CEG source must be a string.')],
    };
  }
  if (text.length > resolved.maxSourceBytes || getTextEncoder().encode(text).byteLength > resolved.maxSourceBytes) {
    return {
      ok: false,
      diagnostics: [
        diagnostic('error', 'CEG_LIMIT_EXCEEDED', '', `Source exceeds ${resolved.maxSourceBytes} bytes.`),
      ],
    };
  }
  const trimmed = text.trimStart();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return parseYamlSubset(text, resolved);
  // Editors on Windows often save UTF-8 with a byte order mark. trimStart skips
  // it and the YAML parser reads past it, but JSON.parse rejects it, so drop one
  // leading U+FEFF on the JSON path only. The size limit still counts the text
  // as given, as it does for YAML.
  if (text.charCodeAt(0) !== 0xfeff) return parseJsonText(text, resolved);
  return parseJsonText(text.slice(1), resolved);
}

export function parseCegSource(text: string, limits?: Partial<CegLimits>): InterpretedSource {
  const sanitized = sanitizeLimits(limits);
  if (!sanitized.ok) return sanitized;
  const parsed = parseAuthoringDocumentWithLimits(text, sanitized.value);
  if (!parsed.ok) return parsed;
  return interpretCegSource(parsed.value, sanitized.value);
}

/** JSON or block YAML, without interpreting the value as CEG Source. */
export function parseAuthoringDocument(
  text: string,
  limits?: Partial<CegLimits>,
): AuthoringDocumentParse {
  const sanitized = sanitizeLimits(limits);
  if (!sanitized.ok) return sanitized;
  return parseAuthoringDocumentWithLimits(text, sanitized.value);
}
