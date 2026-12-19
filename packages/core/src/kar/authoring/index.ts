/**
 * CEG authoring for `@knolo/core/kar/authoring`.
 *
 * Compiles CEG Source into the KarSidecarV1 that KAR evaluates. This module
 * does not retrieve evidence and does not change `kar-1-research-1`.
 * `@knolo/core/experimental/kar/authoring` remains available for the V6 cycle.
 */

import { CEG_LIMITS, interpretCegSource, parseCegSource } from '../../experimental/kar/authoring/index.js';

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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

type SnapshotResult =
  | { ok: true; value: unknown; height: number }
  | { ok: false; code: 'CEG_SOURCE_INVALID' | 'CEG_LIMIT_EXCEEDED'; path: string; message: string };

function snapshotPlainStructure(
  value: unknown,
  path: string,
  active: Set<object>,
  memo: Map<object, { value: unknown; height: number }>,
  depth: number
): SnapshotResult {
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

  if (Array.isArray(value)) {
    active.add(value);
    const len = value.length;
    const copy: unknown[] = [];
    let height = 0;
    try {
      for (let i = 0; i < len; i++) {
        if (value.length !== len) {
          return {
            ok: false,
            code: 'CEG_SOURCE_INVALID',
            path,
            message: 'CEG Source array length changed during validation.',
          };
        }
        const elemPath = `${path}[${i}]`;
        if (!Object.prototype.hasOwnProperty.call(value, i)) {
          return {
            ok: false,
            code: 'CEG_SOURCE_INVALID',
            path: elemPath,
            message: 'CEG Source arrays must not contain sparse holes.',
          };
        }
        let rawElem: unknown;
        try {
          rawElem = value[i];
        } catch {
          return {
            ok: false,
            code: 'CEG_SOURCE_INVALID',
            path: elemPath,
            message: 'CEG Source array element threw while reading.',
          };
        }
        if (value.length !== len) {
          return {
            ok: false,
            code: 'CEG_SOURCE_INVALID',
            path,
            message: 'CEG Source array length changed during validation.',
          };
        }
        const nested = snapshotPlainStructure(rawElem, elemPath, active, memo, depth + 1);
        if (!nested.ok) return nested;
        copy.push(nested.value);
        if (rawElem !== null && typeof rawElem === 'object') {
          height = Math.max(height, 1 + nested.height);
        }
      }
      if (value.length !== len) {
        return {
          ok: false,
          code: 'CEG_SOURCE_INVALID',
          path,
          message: 'CEG Source array length changed during validation.',
        };
      }
    } finally {
      active.delete(value);
    }
    memo.set(value, { value: copy, height });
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

  active.add(value);
  const copy: Record<string, unknown> = {};
  let height = 0;
  try {
    for (const key of Object.keys(value)) {
      const childPath = path ? `${path}.${key}` : key;
      let rawChild: unknown;
      try {
        rawChild = value[key];
      } catch {
        return {
          ok: false,
          code: 'CEG_SOURCE_INVALID',
          path: childPath,
          message: 'CEG Source property threw while reading.',
        };
      }
      const nested = snapshotPlainStructure(rawChild, childPath, active, memo, depth + 1);
      if (!nested.ok) return nested;
      Object.defineProperty(copy, key, {
        value: nested.value,
        enumerable: true,
        writable: true,
        configurable: true,
      });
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
export function validateCegSource(source: unknown): ReturnType<typeof interpretCegSource> {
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
