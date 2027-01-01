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

function readJsonLimits(limits: unknown): ValidatedJsonLimits | null {
  if (limits === null || typeof limits !== 'object') return null;
  try {
    if (Array.isArray(limits)) return null;
    const proto = Object.getPrototypeOf(limits);
    if (proto !== Object.prototype && proto !== null) return null;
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
