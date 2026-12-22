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
import { canonicalCegSource, interpretCegSource, type CegSourceFragment, type CegSourceV1 } from './model.js';
import type { DomainPackV1 } from './domain.js';

export { CEG_BUILD_FORMAT, CEG_COMPILER_ID, CEG_COMPILER_PRODUCER, CEG_IMPORT_MAP_FORMAT, CEG_LIMITS, CEG_SOURCE_VERSION, KAR_DISTRIBUTION_FORMAT } from './constants.js';
export type { CegLimits } from './constants.js';
export type { CegDiagnostic, CegSeverity } from './diagnostics.js';
export type { CegBindingSource, CegConcept, CegEvidenceSelector, CegRelationSource, CegSourceFragment, CegSourceV1 } from './model.js';
export { canonicalCegSource, interpretCegSource } from './model.js';
export { parseCegSource } from './parse.js';
export { openEvidenceCatalog } from './catalog.js';
export type { EvidenceCatalog, EvidenceObject } from './catalog.js';
export { CegSourceBuilder, addCegBinding, addCegConcept, addCegEvidence, addCegRelation, createCegSource, emitCegSourceJson, emitCegSourceYaml, mergeCegSources } from './source.js';
export { lintCegSource } from './lint.js';
export { compileCegSource, serializeCegBuild } from './compile.js';
export type { CegBuildRecord, CegCompilation } from './compile.js';
export { diffCegGraphs } from './diff.js';
export type { CegDiff } from './diff.js';
export { inspectCegQuality, inspectKarReadiness } from './quality.js';
export type { CegQuality, KarReadiness } from './quality.js';
export { buildDistributionFiles, checkCegFreshness, hashBytes, loadKarBundle, validateCegBuild } from './distribution.js';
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
export type { DomainPackV1, DomainRule, PolicyClass, ProducerLimits } from './domain.js';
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
export type { CegObservation, CegProducerProvenance, CegProducerRun, CegProposal, ProposalState } from './proposals.js';
export { renderDomainTest, testDomainFixtures } from './domain-test.js';
export type { DomainFixture, DomainTestReport } from './domain-test.js';
export { coverageCasesFromDomainPack } from './coverage-cases.js';
export type { KarCoveragePackCase, KarCoveragePackExpansion } from './coverage-cases.js';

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

function hasOwn(record: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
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
  try {
    if (Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

function snapshotOwnEnumerableRecord(
  record: Record<string, unknown>
): Record<string, unknown> {
  const copy: Record<string, unknown> = {};
  for (const key of Object.keys(record)) {
    Object.defineProperty(copy, key, {
      value: record[key],
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return copy;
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
  input: CegProducerInput = {},
): Promise<{ source: CegSourceV1; diagnostics: CegCompilation['diagnostics'] }> {
  if (!producer || typeof producer !== 'object' || Array.isArray(producer)) {
    throw new TypeError('CEG producer must be an object with a produce function.');
  }
  const produceFn = producer.produce;
  if (typeof produceFn !== 'function') {
    throw new TypeError('CEG producer must be an object with a produce function.');
  }
  const produced = await produceFn.call(producer, input);
  if (!isPlainObject(produced)) {
    return {
      source: emptyCegSource(),
      diagnostics: [diagnostic('error', 'CEG_SOURCE_INVALID', 'source', 'Producer must return a plain CEG source or fragment object.')],
    };
  }
  const snapshot = snapshotOwnEnumerableRecord(produced);
  if (!hasOwn(snapshot, 'format')) {
    Object.defineProperty(snapshot, 'format', {
      value: CEG_SOURCE_VERSION,
      enumerable: true,
      writable: true,
      configurable: true,
    });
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
}): { compilation: CegCompilation; diff: ReturnType<typeof diffCegGraphs> | null } {
  if (!isPlainObject(input)) {
    return {
      compilation: {
        ok: false,
        diagnostics: [diagnostic('error', 'CEG_SOURCE_INVALID', 'input', 'Rebuild input must be a plain object.')],
      },
      diff: null,
    };
  }
  const record = input as unknown as Record<string, unknown>;
  const source = hasOwn(record, 'source') ? (record.source as CegSourceV1) : (undefined as unknown as CegSourceV1);
  const image = hasOwn(record, 'image') ? (record.image as KarImageInput) : (undefined as unknown as KarImageInput);
  const plan = hasOwn(record, 'plan') ? record.plan : undefined;
  const previous = hasOwn(record, 'previous') ? record.previous : undefined;
  const compilation = compileCegSource({ source, image, plan });
  if (!compilation.ok || previous === undefined) return { compilation, diff: null };
  return { compilation, diff: diffCegGraphs(previous, compilation.sidecar) };
}

