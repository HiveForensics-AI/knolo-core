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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function findInvalidObjectStructure(
  value: unknown,
  path: string,
  seen: Set<object>
): { path: string; message: string } | undefined {
  if (value === null || typeof value !== 'object') return undefined;
  if (seen.has(value)) {
    return { path, message: 'CEG Source object must not contain circular references.' };
  }
  if (Array.isArray(value)) {
    seen.add(value);
    for (let i = 0; i < value.length; i++) {
      if (!Object.prototype.hasOwnProperty.call(value, i)) {
        seen.delete(value);
        return { path: `${path}[${i}]`, message: 'CEG Source arrays must not contain sparse holes.' };
      }
      const nested = findInvalidObjectStructure(value[i], `${path}[${i}]`, seen);
      if (nested) {
        seen.delete(value);
        return nested;
      }
    }
    seen.delete(value);
    return undefined;
  }
  if (!isPlainObject(value)) {
    return { path, message: 'CEG Source values must be plain objects.' };
  }
  seen.add(value);
  for (const key of Object.keys(value)) {
    const childPath = path ? `${path}.${key}` : key;
    const nested = findInvalidObjectStructure(value[key], childPath, seen);
    if (nested) {
      seen.delete(value);
      return nested;
    }
  }
  seen.delete(value);
  return undefined;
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
  const invalid = findInvalidObjectStructure(source, '', new Set());
  if (invalid) {
    return {
      ok: false,
      diagnostics: [
        {
          severity: 'error',
          code: 'CEG_SOURCE_INVALID',
          path: invalid.path,
          message: invalid.message,
        },
      ],
    };
  }
  return interpretCegSource(source, CEG_LIMITS);
}
