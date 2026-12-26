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

const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;

function isWeakRefOrFinalizationRegistry(value: object): boolean {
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
      FINALIZATION_REGISTRY_UNREGISTER.call(value, {});
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  return false;
}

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
  return (proto === Object.prototype || proto === null) && !isWeakRefOrFinalizationRegistry(value);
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
