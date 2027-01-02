/**
 * CEG authoring for `@knolo/core/kar/authoring`.
 *
 * Compiles CEG Source into the KarSidecarV1 that KAR evaluates. This module
 * does not retrieve evidence and does not change `kar-1-research-1`.
 * `@knolo/core/experimental/kar/authoring` remains available for the V6 cycle.
 */

import {
  CEG_LIMITS,
  interpretCegSource,
  parseCegSource,
} from '../../experimental/kar/authoring/index.js';

export {
  CEG_SOURCE_VERSION,
  createCegSource,
  compileCegSource,
  lintCegSource,
  diffCegGraphs,
  parseCegSource,
  emitCegSourceJson,
  emitCegSourceYaml,
  cegNodeId,
  domainPackRoot,
  interpretDomainPack,
  inspectDomainPack,
  testDomainFixtures,
  coverageCasesFromDomainPack,
} from '../../experimental/kar/authoring/index.js';
export type {
  CegCompilation,
  CegDiagnostic,
  CegSourceV1,
  DomainPackV1,
  KarCoveragePackExpansion,
  PolicyClass,
} from '../../experimental/kar/authoring/index.js';

const DEFAULT_CEG_LIMITS = Object.freeze({ ...CEG_LIMITS });
const MAX_ARRAY_LENGTH = 0xffffffff;
const SNAPSHOT_FUNCTION_PLACEHOLDER = Object.freeze(() => undefined);

function hasOwn(record: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function safeIsArray(
  value: unknown
): { ok: true; isArray: boolean } | { ok: false } {
  try {
    return { ok: true, isArray: Array.isArray(value) };
  } catch {
    return { ok: false };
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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  const arrCheck = safeIsArray(value);
  if (!arrCheck.ok || arrCheck.isArray) return false;
  let proto: unknown;
  try {
    proto = Object.getPrototypeOf(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) return false;
  try {
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

function defineOwnDataProperty(
  target: object,
  key: PropertyKey,
  value: unknown
): void {
  const descriptor = Object.create(null) as PropertyDescriptor;
  descriptor.value = value;
  descriptor.enumerable = true;
  descriptor.writable = true;
  descriptor.configurable = true;
  Object.defineProperty(target, key, descriptor);
}

type OwnSnapshotReadResult =
  { ok: true; value: unknown } | { ok: false; reason: 'missing' | 'threw' };

function readOwnSnapshotValue(
  target: object,
  key: PropertyKey
): OwnSnapshotReadResult {
  let own: boolean;
  try {
    own = hasOwn(target, key);
  } catch {
    return { ok: false, reason: 'threw' };
  }
  if (!own) {
    return { ok: false, reason: 'missing' };
  }
  try {
    return {
      ok: true,
      value: (target as Record<PropertyKey, unknown>)[key],
    };
  } catch {
    return { ok: false, reason: 'threw' };
  }
}

function readArrayLength(
  value: unknown[],
  path: string
):
  | { ok: true; length: number }
  | { ok: false; code: 'CEG_SOURCE_INVALID'; path: string; message: string } {
  let rawLen: unknown;
  try {
    rawLen = value.length;
  } catch {
    return {
      ok: false,
      code: 'CEG_SOURCE_INVALID',
      path,
      message: 'CEG Source array length threw while reading.',
    };
  }
  if (
    typeof rawLen !== 'number' ||
    !Number.isSafeInteger(rawLen) ||
    rawLen < 0 ||
    rawLen > MAX_ARRAY_LENGTH ||
    Object.is(rawLen, -0)
  ) {
    return {
      ok: false,
      code: 'CEG_SOURCE_INVALID',
      path,
      message: 'CEG Source array length must be a valid non-negative uint32.',
    };
  }
  return { ok: true, length: rawLen };
}

type SnapshotResult =
  | { ok: true; value: unknown; height: number }
  | {
      ok: false;
      code: 'CEG_SOURCE_INVALID' | 'CEG_LIMIT_EXCEEDED';
      path: string;
      message: string;
    };

function snapshotPlainStructure(
  value: unknown,
  path: string,
  active: Set<object>,
  memo: Map<object, { value: unknown; height: number }>,
  depth: number
): SnapshotResult {
  if (typeof value === 'function') {
    const fnCheck = safeIsArray(value);
    if (!fnCheck.ok) {
      return {
        ok: false,
        code: 'CEG_SOURCE_INVALID',
        path,
        message: 'CEG Source value threw while inspecting.',
      };
    }
    return { ok: true, value: SNAPSHOT_FUNCTION_PLACEHOLDER, height: 0 };
  }
  if (value === null || typeof value !== 'object') {
    return { ok: true, value, height: 0 };
  }
  if (active.has(value)) {
    return {
      ok: false,
      code: 'CEG_SOURCE_INVALID',
      path,
      message: 'CEG Source object must not contain circular references.',
    };
  }
  if (depth > DEFAULT_CEG_LIMITS.maxDepth) {
    return {
      ok: false,
      code: 'CEG_LIMIT_EXCEEDED',
      path,
      message: `CEG Source nesting exceeds maxDepth (${DEFAULT_CEG_LIMITS.maxDepth}).`,
    };
  }
  const cached = memo.get(value);
  if (cached !== undefined) {
    if (depth + cached.height > DEFAULT_CEG_LIMITS.maxDepth) {
      return {
        ok: false,
        code: 'CEG_LIMIT_EXCEEDED',
        path,
        message: `CEG Source nesting exceeds maxDepth (${DEFAULT_CEG_LIMITS.maxDepth}).`,
      };
    }
    return { ok: true, value: cached.value, height: cached.height };
  }

  const arrCheck = safeIsArray(value);
  if (!arrCheck.ok) {
    return {
      ok: false,
      code: 'CEG_SOURCE_INVALID',
      path,
      message: 'CEG Source value threw while inspecting.',
    };
  }

  if (arrCheck.isArray) {
    const arrayValue = value as unknown[];
    const initialLen = readArrayLength(arrayValue, path);
    if (!initialLen.ok) return initialLen;
    const len = initialLen.length;
    active.add(arrayValue);
    const copy: unknown[] = [];
    let height = 0;
    try {
      for (let i = 0; i < len; i++) {
        const beforeLen = readArrayLength(arrayValue, path);
        if (!beforeLen.ok) return beforeLen;
        if (beforeLen.length !== len) {
          return {
            ok: false,
            code: 'CEG_SOURCE_INVALID',
            path,
            message: 'CEG Source array length changed during validation.',
          };
        }
        const elemPath = `${path}[${i}]`;
        const elemRead = readOwnSnapshotValue(arrayValue, i);
        if (!elemRead.ok) {
          if (elemRead.reason === 'missing') {
            return {
              ok: false,
              code: 'CEG_SOURCE_INVALID',
              path: elemPath,
              message: 'CEG Source arrays must not contain sparse holes.',
            };
          }
          return {
            ok: false,
            code: 'CEG_SOURCE_INVALID',
            path: elemPath,
            message: 'CEG Source array element threw while reading.',
          };
        }
        const rawElem = elemRead.value;
        const afterElemLen = readArrayLength(arrayValue, path);
        if (!afterElemLen.ok) return afterElemLen;
        if (afterElemLen.length !== len) {
          return {
            ok: false,
            code: 'CEG_SOURCE_INVALID',
            path,
            message: 'CEG Source array length changed during validation.',
          };
        }
        const nested = snapshotPlainStructure(
          rawElem,
          elemPath,
          active,
          memo,
          depth + 1
        );
        if (!nested.ok) return nested;
        defineOwnDataProperty(copy, i, nested.value);
        if (rawElem !== null && typeof rawElem === 'object') {
          height = Math.max(height, 1 + nested.height);
        }
      }
      const finalLen = readArrayLength(arrayValue, path);
      if (!finalLen.ok) return finalLen;
      if (finalLen.length !== len) {
        return {
          ok: false,
          code: 'CEG_SOURCE_INVALID',
          path,
          message: 'CEG Source array length changed during validation.',
        };
      }
      copy.length = len;
    } finally {
      active.delete(arrayValue);
    }
    memo.set(arrayValue, { value: copy, height });
    return { ok: true, value: copy, height };
  }

  if (!isPlainObject(value)) {
    return {
      ok: false,
      code: 'CEG_SOURCE_INVALID',
      path,
      message: 'CEG Source values must be plain objects.',
    };
  }

  let keys: string[];
  try {
    keys = Object.keys(value);
  } catch {
    return {
      ok: false,
      code: 'CEG_SOURCE_INVALID',
      path,
      message: 'CEG Source object keys threw while inspecting.',
    };
  }

  active.add(value);
  const copy: Record<string, unknown> = {};
  let height = 0;
  try {
    for (const key of keys) {
      const childPath = path ? `${path}.${key}` : key;
      const childRead = readOwnSnapshotValue(value, key);
      if (!childRead.ok) {
        if (childRead.reason === 'missing') {
          continue;
        }
        return {
          ok: false,
          code: 'CEG_SOURCE_INVALID',
          path: childPath,
          message: 'CEG Source property threw while reading.',
        };
      }
      const rawChild = childRead.value;
      const nested = snapshotPlainStructure(
        rawChild,
        childPath,
        active,
        memo,
        depth + 1
      );
      if (!nested.ok) return nested;
      defineOwnDataProperty(copy, key, nested.value);
      if (rawChild !== null && typeof rawChild === 'object') {
        height = Math.max(height, 1 + nested.height);
      }
    }
  } finally {
    active.delete(value);
  }
  memo.set(value, { value: copy, height });
  return { ok: true, value: copy, height };
}

/** Validate one CEG Source document or YAML/JSON text. This does not compile a sidecar. */
export function validateCegSource(
  source: unknown
): ReturnType<typeof interpretCegSource> {
  if (typeof source === 'string') return parseCegSource(source);
  if (!isPlainObject(source)) {
    return {
      ok: false,
      diagnostics: [
        {
          severity: 'error',
          code: 'CEG_SOURCE_INVALID',
          path: '',
          message: 'CEG Source must be a plain object.',
        },
      ],
    };
  }
  const snapshot = snapshotPlainStructure(source, '', new Set(), new Map(), 0);
  if (!snapshot.ok) {
    return {
      ok: false,
      diagnostics: [
        {
          severity: 'error',
          code: snapshot.code,
          path: snapshot.path,
          message: snapshot.message,
        },
      ],
    };
  }
  return interpretCegSource(snapshot.value, DEFAULT_CEG_LIMITS);
}
