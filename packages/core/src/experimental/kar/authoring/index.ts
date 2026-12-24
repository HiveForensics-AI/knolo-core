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
  InterpretedSource,
} from './model.js';
export { canonicalCegSource, interpretCegSource } from './model.js';
export { parseCegSource } from './parse.js';
export { openEvidenceCatalog } from './catalog.js';
export type { EvidenceCatalog, EvidenceObject } from './catalog.js';
export type { KarImageInput } from '../v5.js';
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
  DomainBindingRule,
  DomainConcept,
  DomainConceptKind,
  DomainPackV1,
  DomainRelationRef,
  DomainRule,
  InterpretedDomain,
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
  CegAliasProposal,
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

function hasOwn(record: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(HAS_OWN, record, [key]);
}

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
    if (hasOwn(value, Symbol.toStringTag)) return true;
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

function isPlainObject(value: unknown): value is Record<string, unknown> {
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

function defineOwnDataProperty(
  target: object,
  key: string,
  value: unknown
): void {
  const desc = Object.create(null) as PropertyDescriptor;
  desc.value = value;
  desc.enumerable = true;
  desc.writable = true;
  desc.configurable = true;
  Object.defineProperty(target, key, desc);
}

function snapshotOwnEnumerableRecord(
  record: Record<string, unknown>
): Record<string, unknown> | null {
  try {
    const copy: Record<string, unknown> = Object.create(null);
    for (const key of Object.keys(record)) {
      defineOwnDataProperty(copy, key, record[key]);
    }
    return copy;
  } catch {
    return null;
  }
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
  let isProducerObj = false;
  try {
    isProducerObj =
      Boolean(producer) &&
      typeof producer === 'object' &&
      !ARRAY_IS_ARRAY(producer);
  } catch {
    isProducerObj = false;
  }
  if (!isProducerObj) {
    throw new TypeError(
      'CEG producer must be an object with a produce function.'
    );
  }
  if (!isPlainObject(input)) {
    throw new TypeError('CEG producer input must be a plain object.');
  }
  let produceFn: unknown;
  try {
    produceFn = producer.produce;
  } catch {
    throw new TypeError(
      'CEG producer must be an object with a produce function.'
    );
  }
  if (typeof produceFn !== 'function') {
    throw new TypeError(
      'CEG producer must be an object with a produce function.'
    );
  }
  const produced = await REFLECT_APPLY(produceFn, producer, [input]);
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
  const snapshot = snapshotOwnEnumerableRecord(produced);
  if (!snapshot) {
    return {
      source: emptyCegSource(),
      diagnostics: [
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'source',
          'Producer output properties could not be read.'
        ),
      ],
    };
  }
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
  let source: CegSourceV1;
  let image: KarImageInput;
  let plan: unknown;
  let previous: unknown;
  try {
    source = hasOwn(record, 'source')
      ? (record.source as CegSourceV1)
      : (undefined as unknown as CegSourceV1);
    image = hasOwn(record, 'image')
      ? (record.image as KarImageInput)
      : (undefined as unknown as KarImageInput);
    plan = hasOwn(record, 'plan') ? record.plan : undefined;
    previous = hasOwn(record, 'previous') ? record.previous : undefined;
  } catch {
    return {
      compilation: {
        ok: false,
        diagnostics: [
          diagnostic(
            'error',
            'CEG_SOURCE_INVALID',
            'input',
            'Rebuild input could not be read.'
          ),
        ],
      },
      diff: null,
    };
  }
  const compilation = compileCegSource({ source, image, plan });
  if (!compilation.ok || previous === undefined)
    return { compilation, diff: null };
  return { compilation, diff: diffCegGraphs(previous, compilation.sidecar) };
}
