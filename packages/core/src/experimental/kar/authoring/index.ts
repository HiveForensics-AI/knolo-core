/**
 * CEG authoring for `@knolo/core/experimental/kar/authoring`.
 *
 * @deprecated Import from `@knolo/core/kar/authoring`, which re-exports
 * this module. This path stays operational for the V6 cycle.
 *
 * This module compiles human source into the frozen KarSidecarV1 consumed by
 * `kar-1-research-1`. It does not change KAR retrieval. It does not call a model.
 */

import type { KarImageInput } from '../v5.js';
import { compileCegSource, type CegCompilation } from './compile.js';
import { CEG_LIMITS, CEG_SOURCE_VERSION } from './constants.js';
import { diffCegGraphs } from './diff.js';
import { diagnostic } from './diagnostics.js';
import {
  canonicalCegSource,
  interpretCegSource,
  type CegSourceFragment,
  type CegSourceV1,
} from './model.js';
import type { DomainPackV1 } from './domain.js';

export {
  CEG_BUILD_FORMAT,
  CEG_COMPILER_ID,
  CEG_COMPILER_PRODUCER,
  CEG_IMPORT_MAP_FORMAT,
  CEG_LIMITS,
  CEG_SOURCE_VERSION,
  KAR_DISTRIBUTION_FORMAT,
} from './constants.js';
export type { CegLimits } from './constants.js';
export type { CegDiagnostic, CegSeverity } from './diagnostics.js';
export type {
  CegBindingSource,
  CegConcept,
  CegEvidenceSelector,
  CegRelationSource,
  CegSourceFragment,
  CegSourceV1,
} from './model.js';
export { canonicalCegSource, interpretCegSource } from './model.js';
export { parseCegSource } from './parse.js';
export { openEvidenceCatalog } from './catalog.js';
export type { EvidenceCatalog, EvidenceObject } from './catalog.js';
export {
  CegSourceBuilder,
  addCegBinding,
  addCegConcept,
  addCegEvidence,
  addCegRelation,
  createCegSource,
  emitCegSourceJson,
  emitCegSourceYaml,
  mergeCegSources,
} from './source.js';
export { lintCegSource } from './lint.js';
export { compileCegSource, serializeCegBuild } from './compile.js';
export type { CegBuildRecord, CegCompilation } from './compile.js';
export { diffCegGraphs } from './diff.js';
export type { CegDiff } from './diff.js';
export { inspectCegQuality, inspectKarReadiness } from './quality.js';
export type { CegQuality, KarReadiness } from './quality.js';
export {
  buildDistributionFiles,
  checkCegFreshness,
  hashBytes,
  loadKarBundle,
  validateCegBuild,
} from './distribution.js';
export type { KarDistributionManifest } from './distribution.js';
export { importClaimGraph, readImageClaimGraph } from './import-claim.js';
export { importJsonGraph } from './import-json.js';
export { renderCegReview, reviewCegSource } from './review.js';
export type { CegReview } from './review.js';
export { cegBindingId, cegNodeId, cegRelationId } from './ids.js';
export { parseAuthoringDocument } from './parse.js';
export {
  CEG_DECISIONS_FORMAT,
  CEG_DOMAIN_FORMAT,
  CEG_MODEL_PROPOSALS_FORMAT,
  CEG_ONTOLOGY_MAP_FORMAT,
  CEG_PRODUCER_RUN_FORMAT,
  MODEL_PRODUCER_ID,
  MODEL_PRODUCER_VERSION,
  ONTOLOGY_PRODUCER_ID,
  ONTOLOGY_PRODUCER_VERSION,
  PRODUCER_LIMITS,
  RULE_PRODUCER_ID,
  RULE_PRODUCER_VERSION,
  domainPackRoot,
  inspectDomainPack,
  instantiatePlanTemplate,
  interpretDomainPack,
  regexIsSafe,
} from './domain.js';
export type {
  DomainPackV1,
  DomainRule,
  PolicyClass,
  ProducerLimits,
} from './domain.js';
export { createRuleCegProducer, runRuleProducer } from './rules.js';
export type { ProducerCache } from './rules.js';
export { createOntologyCegProducer, runOntologyProducer } from './ontology.js';
export { validateModelProposals } from './model-proposals.js';
export {
  applyProducerDecisions,
  explainCegProposal,
  mergeProducerFragments,
  renderProducerReview,
} from './proposals.js';
export type {
  CegObservation,
  CegProducerProvenance,
  CegProducerRun,
  CegProposal,
  ProposalState,
} from './proposals.js';
export { renderDomainTest, testDomainFixtures } from './domain-test.js';
export type { DomainFixture, DomainTestReport } from './domain-test.js';
export { coverageCasesFromDomainPack } from './coverage-cases.js';
export type {
  KarCoveragePackCase,
  KarCoveragePackExpansion,
} from './coverage-cases.js';

export type CegProducerInput = {
  image?: KarImageInput;
  notes?: string;
  domainPack?: DomainPackV1;
};

export interface CegProducer {
  id: string;
  version: string;
  produce(input: CegProducerInput): Promise<CegSourceV1 | CegSourceFragment>;
}

const DEFAULT_CEG_LIMITS = Object.freeze({ ...CEG_LIMITS });
const MAX_ARRAY_LENGTH = 0xffffffff;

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
  return proto === Object.prototype || proto === null;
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

type OwnReadResult = { ok: true; value: unknown } | { ok: false };

function readOwnProperty(
  record: Record<string, unknown>,
  key: string
): OwnReadResult {
  let own: boolean;
  try {
    own = hasOwn(record, key);
  } catch {
    return { ok: false };
  }
  if (!own) {
    return { ok: true, value: undefined };
  }
  try {
    return { ok: true, value: record[key] };
  } catch {
    return { ok: false };
  }
}

type OwnDescriptorReadResult =
  { ok: true; value: unknown } | { ok: false; reason: 'missing' | 'threw' };

function readOwnDescriptorValue(
  target: object,
  key: PropertyKey
): OwnDescriptorReadResult {
  let descriptor: PropertyDescriptor | undefined;
  try {
    descriptor = Object.getOwnPropertyDescriptor(target, key);
  } catch {
    return { ok: false, reason: 'threw' };
  }
  if (descriptor === undefined) {
    return { ok: false, reason: 'missing' };
  }
  if (hasOwn(descriptor, 'get') || hasOwn(descriptor, 'set')) {
    const getter = hasOwn(descriptor, 'get') ? descriptor.get : undefined;
    if (typeof getter !== 'function') {
      return { ok: true, value: undefined };
    }
    try {
      return { ok: true, value: getter.call(target) };
    } catch {
      return { ok: false, reason: 'threw' };
    }
  }
  return {
    ok: true,
    value: hasOwn(descriptor, 'value') ? descriptor.value : undefined,
  };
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
      message: 'Producer source array length threw while reading.',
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
      message:
        'Producer source array length must be a valid non-negative uint32.',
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
        message: 'Producer source value threw while inspecting.',
      };
    }
    return { ok: true, value, height: 0 };
  }
  if (value === null || typeof value !== 'object') {
    return { ok: true, value, height: 0 };
  }
  if (active.has(value)) {
    return {
      ok: false,
      code: 'CEG_SOURCE_INVALID',
      path,
      message: 'Producer source object must not contain circular references.',
    };
  }
  if (depth > DEFAULT_CEG_LIMITS.maxDepth) {
    return {
      ok: false,
      code: 'CEG_LIMIT_EXCEEDED',
      path,
      message: `Producer source nesting exceeds maxDepth (${DEFAULT_CEG_LIMITS.maxDepth}).`,
    };
  }
  const cached = memo.get(value);
  if (cached !== undefined) {
    if (depth + cached.height > DEFAULT_CEG_LIMITS.maxDepth) {
      return {
        ok: false,
        code: 'CEG_LIMIT_EXCEEDED',
        path,
        message: `Producer source nesting exceeds maxDepth (${DEFAULT_CEG_LIMITS.maxDepth}).`,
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
      message: 'Producer source value threw while inspecting.',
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
            message: 'Producer source array length changed during validation.',
          };
        }
        const elemPath = `${path}[${i}]`;
        const elemRead = readOwnDescriptorValue(arrayValue, i);
        if (!elemRead.ok) {
          if (elemRead.reason === 'missing') {
            return {
              ok: false,
              code: 'CEG_SOURCE_INVALID',
              path: elemPath,
              message: 'Producer source arrays must not contain sparse holes.',
            };
          }
          return {
            ok: false,
            code: 'CEG_SOURCE_INVALID',
            path: elemPath,
            message: 'Producer source array element threw while reading.',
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
            message: 'Producer source array length changed during validation.',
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
          message: 'Producer source array length changed during validation.',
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
      message: 'Producer source values must be plain objects.',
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
      message: 'Producer source keys threw while inspecting.',
    };
  }

  active.add(value);
  const copy: Record<string, unknown> = {};
  let height = 0;
  try {
    for (const key of keys) {
      const childPath = `${path}.${key}`;
      const childRead = readOwnDescriptorValue(value, key);
      if (!childRead.ok) {
        if (childRead.reason === 'missing') {
          continue;
        }
        return {
          ok: false,
          code: 'CEG_SOURCE_INVALID',
          path: childPath,
          message: `Producer source property "${key}" threw while reading.`,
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

function emptyCegSource(): CegSourceV1 {
  return {
    format: CEG_SOURCE_VERSION,
    concepts: {},
    evidence: {},
    relations: [],
    bindings: [],
    requirements: [],
  };
}

export async function produceCegSource(
  producer: CegProducer,
  input: CegProducerInput = {}
): Promise<{
  source: CegSourceV1;
  diagnostics: CegCompilation['diagnostics'];
}> {
  if (!producer || typeof producer !== 'object') {
    throw new TypeError(
      'CEG producer must be an object with a produce function.'
    );
  }
  let isArr: boolean;
  let produceFn: unknown;
  try {
    isArr = Array.isArray(producer);
    produceFn = isArr ? undefined : producer.produce;
  } catch {
    throw new TypeError(
      'CEG producer must be an object with a produce function.'
    );
  }
  if (isArr || typeof produceFn !== 'function') {
    throw new TypeError(
      'CEG producer must be an object with a produce function.'
    );
  }
  const produced = await produceFn.call(producer, input);
  if (!isPlainObject(produced)) {
    return {
      source: emptyCegSource(),
      diagnostics: [
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'source',
          'Producer must return a plain CEG source or fragment object.'
        ),
      ],
    };
  }
  const snapshotResult = snapshotPlainStructure(
    produced,
    'source',
    new Set(),
    new Map(),
    0
  );
  if (!snapshotResult.ok) {
    return {
      source: emptyCegSource(),
      diagnostics: [
        diagnostic(
          'error',
          snapshotResult.code,
          snapshotResult.path,
          snapshotResult.message
        ),
      ],
    };
  }
  const snapshot = snapshotResult.value as Record<string, unknown>;
  if (!hasOwn(snapshot, 'format')) {
    defineOwnDataProperty(snapshot, 'format', CEG_SOURCE_VERSION);
  }
  const interpreted = interpretCegSource(snapshot, DEFAULT_CEG_LIMITS);
  if (!interpreted.ok) {
    return { source: emptyCegSource(), diagnostics: interpreted.diagnostics };
  }
  return { source: canonicalCegSource(interpreted.source), diagnostics: [] };
}

export function rebuildCegSource(input: {
  source: CegSourceV1;
  image: KarImageInput;
  previous?: unknown;
  plan?: unknown;
}): {
  compilation: CegCompilation;
  diff: ReturnType<typeof diffCegGraphs> | null;
} {
  if (!isPlainObject(input)) {
    return {
      compilation: {
        ok: false,
        diagnostics: [
          diagnostic(
            'error',
            'CEG_SOURCE_INVALID',
            'input',
            'Rebuild input must be a plain object.'
          ),
        ],
      },
      diff: null,
    };
  }
  const record = input as unknown as Record<string, unknown>;
  const sourceRead = readOwnProperty(record, 'source');
  if (!sourceRead.ok) {
    return {
      compilation: {
        ok: false,
        diagnostics: [
          diagnostic(
            'error',
            'CEG_SOURCE_INVALID',
            'input.source',
            'Rebuild input property "source" threw while reading.'
          ),
        ],
      },
      diff: null,
    };
  }
  const imageRead = readOwnProperty(record, 'image');
  if (!imageRead.ok) {
    return {
      compilation: {
        ok: false,
        diagnostics: [
          diagnostic(
            'error',
            'CEG_SOURCE_INVALID',
            'input.image',
            'Rebuild input property "image" threw while reading.'
          ),
        ],
      },
      diff: null,
    };
  }
  const planRead = readOwnProperty(record, 'plan');
  if (!planRead.ok) {
    return {
      compilation: {
        ok: false,
        diagnostics: [
          diagnostic(
            'error',
            'CEG_SOURCE_INVALID',
            'input.plan',
            'Rebuild input property "plan" threw while reading.'
          ),
        ],
      },
      diff: null,
    };
  }
  const previousRead = readOwnProperty(record, 'previous');
  if (!previousRead.ok) {
    return {
      compilation: {
        ok: false,
        diagnostics: [
          diagnostic(
            'error',
            'CEG_SOURCE_INVALID',
            'input.previous',
            'Rebuild input property "previous" threw while reading.'
          ),
        ],
      },
      diff: null,
    };
  }
  const source = sourceRead.value as CegSourceV1;
  const image = imageRead.value as KarImageInput;
  const plan = planRead.value;
  const previous = previousRead.value;
  const compilation = compileCegSource({ source, image, plan });
  if (!compilation.ok || previous === undefined)
    return { compilation, diff: null };
  return { compilation, diff: diffCegGraphs(previous, compilation.sidecar) };
}
