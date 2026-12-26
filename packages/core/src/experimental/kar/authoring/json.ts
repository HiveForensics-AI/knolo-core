import type { CegLimits } from './constants.js';
import {
  diagnostic,
  isReservedObjectKey,
  type CegDiagnostic,
} from './diagnostics.js';

export type JsonParse =
  { ok: true; value: unknown } | { ok: false; diagnostics: CegDiagnostic[] };

type ValidatedJsonLimits = {
  maxSourceBytes: number;
  maxDepth: number;
  maxLines: number | null;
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
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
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

function readOwnPositiveSafeInt(
  record: Record<string, unknown>,
  key: string
): number | null {
  try {
    const desc = Object.getOwnPropertyDescriptor(record, key);
    if (
      !desc ||
      !REFLECT_APPLY(HAS_OWN, desc, ['enumerable']) ||
      desc.enumerable !== true
    ) {
      return null;
    }
    const value = REFLECT_APPLY(HAS_OWN, desc, ['value'])
      ? desc.value
      : typeof desc.get === 'function'
        ? REFLECT_APPLY(desc.get, record, [])
        : undefined;
    if (
      typeof value !== 'number' ||
      !Number.isSafeInteger(value) ||
      Object.is(value, -0) ||
      value <= 0
    ) {
      return null;
    }
    return value;
  } catch {
    return null;
  }
}

function readJsonLimits(limits: unknown): ValidatedJsonLimits | null {
  if (!isPlainRecord(limits)) return null;
  const maxSourceBytes = readOwnPositiveSafeInt(limits, 'maxSourceBytes');
  const maxDepth = readOwnPositiveSafeInt(limits, 'maxDepth');
  if (maxSourceBytes === null || maxDepth === null) return null;
  let maxLinesDesc: PropertyDescriptor | undefined;
  try {
    maxLinesDesc = Object.getOwnPropertyDescriptor(limits, 'maxLines');
  } catch {
    return null;
  }
  let maxLines: number | null = null;
  if (maxLinesDesc !== undefined) {
    maxLines = readOwnPositiveSafeInt(limits, 'maxLines');
    if (maxLines === null) return null;
  }
  return { maxSourceBytes, maxDepth, maxLines };
}

function exceedsLineLimit(text: string, maxLines: number): boolean {
  let lines = 1;
  if (lines > maxLines) return true;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code === 0x0d) {
      lines += 1;
      if (lines > maxLines) return true;
      if (i + 1 < text.length && text.charCodeAt(i + 1) === 0x0a) {
        i += 1;
      }
    } else if (code === 0x0a) {
      lines += 1;
      if (lines > maxLines) return true;
    }
  }
  return false;
}

function exceedsUtf8ByteLimit(text: string, maxSourceBytes: number): boolean {
  if (text.length > maxSourceBytes) return true;
  let bytes = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      if (i + 1 < text.length) {
        const next = text.charCodeAt(i + 1);
        if (next >= 0xdc00 && next <= 0xdfff) {
          bytes += 4;
          i += 1;
        } else {
          bytes += 3;
        }
      } else {
        bytes += 3;
      }
    } else {
      bytes += 3;
    }
    if (bytes > maxSourceBytes) return true;
  }
  return false;
}

/** JSON.parse plus a linear duplicate-key rejection. Objects keep fail-closed authoring. */
export function parseJsonText(text: string, limits: CegLimits): JsonParse {
  if (typeof text !== 'string') {
    return fail('CEG_PARSE', '', 'JSON source must be a string.');
  }
  const validated = readJsonLimits(limits);
  if (!validated) {
    return fail('CEG_LIMIT_EXCEEDED', '', 'Invalid CEG limits.');
  }
  if (exceedsUtf8ByteLimit(text, validated.maxSourceBytes)) {
    return fail(
      'CEG_LIMIT_EXCEEDED',
      '',
      `Source exceeds ${validated.maxSourceBytes} bytes.`
    );
  }
  if (
    validated.maxLines !== null &&
    exceedsLineLimit(text, validated.maxLines)
  ) {
    return fail(
      'CEG_LIMIT_EXCEEDED',
      '',
      `Source exceeds ${validated.maxLines} lines.`
    );
  }
  const duplicate = findDuplicateKey(text, validated.maxDepth);
  if (duplicate) return { ok: false, diagnostics: [duplicate] };
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'JSON parse failed.';
    return fail('CEG_PARSE', '', message);
  }
}

function findDuplicateKey(
  text: string,
  maxDepth: number
): CegDiagnostic | null {
  const stack: Array<Set<string> | null> = [];
  let index = 0;
  let expectKey = false;
  while (index < text.length) {
    const ch = text[index];
    if (ch === '"') {
      const read = readString(text, index);
      if (!read)
        return diagnostic('error', 'CEG_PARSE', '', 'Unclosed JSON string.');
      if (expectKey && stack.length > 0) {
        const keys = stack[stack.length - 1];
        if (keys) {
          if (isReservedObjectKey(read.value)) {
            return diagnostic(
              'error',
              'CEG_PARSE',
              read.value,
              `JSON key "${read.value}" is not allowed.`
            );
          }
          if (keys.has(read.value)) {
            return diagnostic(
              'error',
              'CEG_DUPLICATE_KEY',
              read.value,
              `Duplicate JSON key "${read.value}".`
            );
          }
          keys.add(read.value);
        }
        expectKey = false;
      }
      index = read.next;
      continue;
    }
    if (ch === '{') {
      if (stack.length + 1 > maxDepth) {
        return diagnostic(
          'error',
          'CEG_LIMIT_EXCEEDED',
          '',
          'JSON nesting is too deep.'
        );
      }
      stack.push(new Set());
      expectKey = true;
      index += 1;
      continue;
    }
    if (ch === '}') {
      if (stack.length === 0 || stack[stack.length - 1] === null) {
        return diagnostic(
          'error',
          'CEG_PARSE',
          '',
          'Unexpected closing brace.'
        );
      }
      stack.pop();
      expectKey = false;
      index += 1;
      continue;
    }
    if (ch === '[') {
      if (stack.length + 1 > maxDepth) {
        return diagnostic(
          'error',
          'CEG_LIMIT_EXCEEDED',
          '',
          'JSON nesting is too deep.'
        );
      }
      stack.push(null);
      expectKey = false;
      index += 1;
      continue;
    }
    if (ch === ']') {
      if (stack.length === 0 || stack[stack.length - 1] !== null) {
        return diagnostic(
          'error',
          'CEG_PARSE',
          '',
          'Unexpected closing bracket.'
        );
      }
      stack.pop();
      expectKey = false;
      index += 1;
      continue;
    }
    if (ch === ',') {
      const frame = stack[stack.length - 1];
      expectKey = frame instanceof Set;
      index += 1;
      continue;
    }
    if (ch === ':') {
      expectKey = false;
      index += 1;
      continue;
    }
    index += 1;
  }
  return null;
}

function readString(
  text: string,
  start: number
): { value: string; next: number } | null {
  for (let index = start + 1; index < text.length; index += 1) {
    const ch = text[index];
    if (ch === '\\') {
      const next = text[index + 1];
      if (next === undefined) return null;
      index += 1;
      continue;
    }
    if (ch === '"') {
      try {
        return {
          value: JSON.parse(text.slice(start, index + 1)) as string,
          next: index + 1,
        };
      } catch {
        return null;
      }
    }
  }
  return null;
}

function fail(code: string, path: string, message: string): JsonParse {
  return { ok: false, diagnostics: [diagnostic('error', code, path, message)] };
}
