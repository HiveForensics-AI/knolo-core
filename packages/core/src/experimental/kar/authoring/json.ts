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
};

function readOwnPositiveSafeInt(
  record: Record<string, unknown>,
  key: string
): number | null {
  try {
    const desc = Object.getOwnPropertyDescriptor(record, key);
    if (!desc || !desc.enumerable) return null;
    const value = desc.get ? desc.get.call(record) : desc.value;
    if (
      typeof value !== 'number' ||
      !Number.isSafeInteger(value) ||
      value <= 0
    ) {
      return null;
    }
    return value;
  } catch {
    return null;
  }
}


const NOOP = (): void => {};
const OBJECT_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const REGEXP_EXEC = RegExp.prototype.exec;
const PROMISE_THEN = Promise.prototype.then;
const ARRAY_BUFFER_BYTE_LENGTH_PROBE = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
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
  if (Object.prototype.hasOwnProperty.call(value, Symbol.toStringTag)) return true;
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
  try { DATE_VALUE_OF.call(value); return true; } catch { /* not Date */ }
  try { MAP_HAS.call(value, undefined); return true; } catch { /* not Map */ }
  try { SET_HAS.call(value, undefined); return true; } catch { /* not Set */ }
  try { WEAK_MAP_HAS.call(value, value); return true; } catch { /* not WeakMap */ }
  try { WEAK_SET_HAS.call(value, value); return true; } catch { /* not WeakSet */ }
  try { REGEXP_EXEC.call(value, ''); return true; } catch { /* not RegExp */ }
  try { PROMISE_THEN.call(value, NOOP, NOOP); return true; } catch { /* not Promise */ }
  if (ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try { ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not ArrayBuffer */ }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try { SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not SharedArrayBuffer */ }
  }
  if (DATA_VIEW_BYTE_LENGTH_PROBE) {
    try { DATA_VIEW_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not DataView */ }
  }
  try { BOOLEAN_VALUE_OF.call(value); return true; } catch { /* not Boolean */ }
  try { NUMBER_VALUE_OF.call(value); return true; } catch { /* not Number */ }
  try { STRING_VALUE_OF.call(value); return true; } catch { /* not String */ }
  try { SYMBOL_VALUE_OF.call(value); return true; } catch { /* not Symbol */ }
  if (BIGINT_VALUE_OF) {
    try { BIGINT_VALUE_OF.call(value); return true; } catch { /* not BigInt */ }
  }
  return false;
}

function readJsonLimits(limits: unknown): ValidatedJsonLimits | null {
  if (limits === null || typeof limits !== 'object') return null;
  try {
    if (Array.isArray(limits)) return null;
    const proto = Object.getPrototypeOf(limits);
    if (proto !== Object.prototype && proto !== null) return null;
    if (hasExoticBrand(limits)) return null;
  } catch {
    return null;
  }
  const record = limits as Record<string, unknown>;
  const maxSourceBytes = readOwnPositiveSafeInt(record, 'maxSourceBytes');
  const maxDepth = readOwnPositiveSafeInt(record, 'maxDepth');
  if (maxSourceBytes === null || maxDepth === null) return null;
  return { maxSourceBytes, maxDepth };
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
