import { canonicalize } from '../canonicalize.js';
import type { EvidenceCatalog } from './catalog.js';
import {
  diagnostic,
  isReservedObjectKey,
  sortDiagnostics,
  type CegDiagnostic,
} from './diagnostics.js';
import {
  CEG_MODEL_PROPOSALS_FORMAT,
  CEG_PRODUCER_RUN_FORMAT,
  MODEL_PRODUCER_ID,
  MODEL_PRODUCER_VERSION,
  compareText,
  domainPackRoot,
  type DomainPackV1,
} from './domain.js';
import { isRealDate } from './model.js';
import {
  canonicalRun,
  emptySource,
  observationId,
  packProvenance,
  producerConfigRoot,
  producerInputRoot,
  proposalId,
  textDigestOf,
  type CegAliasProposal,
  type CegObservation,
  type CegProducerRun,
  type CegProposal,
} from './proposals.js';

/**
 * Validates model proposal JSON. This module does not call a model.
 * Every proposal stays PROPOSED. autoAcceptModelOutput is false in this phase.
 */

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

function snapshotRow(
  raw: Record<string, unknown>
): Record<string, unknown> | null {
  try {
    const out: Record<string, unknown> = Object.create(null);
    for (const key of Object.keys(raw)) {
      Object.defineProperty(out, key, {
        value: raw[key],
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return out;
  } catch {
    return null;
  }
}

export function validateModelProposals(input: {
  output: unknown;
  catalog?: EvidenceCatalog;
  domainPack?: DomainPackV1;
  model?: { id: string; version: string };
}):
  | { ok: true; run: CegProducerRun }
  | { ok: false; diagnostics: CegDiagnostic[] } {
  const diagnostics: CegDiagnostic[] = [];
  if (!isRecord(input)) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_PRODUCER_OUTPUT_INVALID',
          '',
          'Model output must be ceg-model-proposals-1.'
        ),
      ],
    };
  }
  let output: unknown;
  let catalog: EvidenceCatalog | undefined;
  let domainPack: DomainPackV1 | undefined;
  let inputModel: unknown;
  try {
    output = ownProp(input, 'output');
    catalog = ownProp(input, 'catalog') as EvidenceCatalog | undefined;
    domainPack = ownProp(input, 'domainPack') as DomainPackV1 | undefined;
    inputModel = ownProp(input, 'model');
  } catch {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_PRODUCER_OUTPUT_INVALID',
          '',
          'Model proposal input could not be read.'
        ),
      ],
    };
  }
  if (!isRecord(output)) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_PRODUCER_OUTPUT_INVALID',
          '',
          'Model output must be ceg-model-proposals-1.'
        ),
      ],
    };
  }
  const snappedOutput = snapshotRow(output);
  if (
    !snappedOutput ||
    ownProp(snappedOutput, 'format') !== CEG_MODEL_PROPOSALS_FORMAT
  ) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_PRODUCER_OUTPUT_INVALID',
          '',
          'Model output must be ceg-model-proposals-1.'
        ),
      ],
    };
  }
  const model =
    readModelIdentity(ownProp(snappedOutput, 'model')) ??
    readModelIdentity(inputModel);
  if (!model)
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_PRODUCER_OUTPUT_INVALID',
        'model',
        'Model output needs a model id and version.'
      )
    );
  const concepts = arrayOf(
    ownProp(snappedOutput, 'concepts'),
    'concepts',
    diagnostics
  );
  const relations = arrayOf(
    ownProp(snappedOutput, 'relations'),
    'relations',
    diagnostics
  );
  const bindings = arrayOf(
    ownProp(snappedOutput, 'bindings'),
    'bindings',
    diagnostics
  );
  const rawAliases = ownProp(snappedOutput, 'aliases');
  const aliasesIn = arrayOf(
    rawAliases === undefined ? [] : rawAliases,
    'aliases',
    diagnostics
  );
  if (
    diagnostics.some((item) => item.severity === 'error') ||
    !model ||
    !concepts ||
    !relations ||
    !bindings ||
    !aliasesIn
  ) {
    return { ok: false, diagnostics: sortDiagnostics(diagnostics) };
  }
  const vocabulary = new Set(domainPack?.relations ?? []);
  const knownConcepts = new Set<string>();
  const proposals: CegProposal[] = [];
  const observations: CegObservation[] = [];
  const aliases: CegAliasProposal[] = [];
  for (let index = 0; index < concepts.length; index += 1) {
    const item = concepts[index];
    const name = readString(item, 'name');
    const evidenceId = readString(item, 'evidenceId');
    if (!name || !evidenceId) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_PRODUCER_UNGROUNDED',
          `concepts[${index}]`,
          'A model concept needs a name and an evidence id.'
        )
      );
      continue;
    }
    if (isReservedObjectKey(name) || isReservedObjectKey(evidenceId)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_PRODUCER_OUTPUT_INVALID',
          `concepts[${index}]`,
          'Model concept identifiers must not use reserved keys.'
        )
      );
      continue;
    }
    const ground = grounded(
      evidenceId,
      item,
      catalog,
      diagnostics,
      `concepts[${index}]`
    );
    if (!ground.ok) continue;
    knownConcepts.add(name);
    const observation = observe(
      evidenceId,
      ground.span,
      ground.excerpt,
      `model.concept.${name}`
    );
    observations.push(observation);
    proposals.push(
      propose({ concepts: { [name]: {} } }, observation, evidenceId, undefined)
    );
  }
  for (let index = 0; index < relations.length; index += 1) {
    const item = relations[index];
    const from = readString(item, 'from');
    const type = readString(item, 'type');
    const to = readString(item, 'to');
    const evidenceId = readString(item, 'evidenceId');
    if (!from || !type || !to || !evidenceId) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_PRODUCER_UNGROUNDED',
          `relations[${index}]`,
          'A model relation needs endpoints, a type, and an evidence id.'
        )
      );
      continue;
    }
    if (
      isReservedObjectKey(from) ||
      isReservedObjectKey(to) ||
      isReservedObjectKey(evidenceId)
    ) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_PRODUCER_OUTPUT_INVALID',
          `relations[${index}]`,
          'Model relation identifiers must not use reserved keys.'
        )
      );
      continue;
    }
    if (domainPack && !vocabulary.has(type)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_PRODUCER_RELATION_UNKNOWN',
          `relations[${index}]`,
          `Relation "${type}" is outside the domain vocabulary.`
        )
      );
      continue;
    }
    const ground = grounded(
      evidenceId,
      item,
      catalog,
      diagnostics,
      `relations[${index}]`
    );
    if (!ground.ok) continue;
    knownConcepts.add(from);
    knownConcepts.add(to);
    const observation = observe(
      evidenceId,
      ground.span,
      ground.excerpt,
      `model.relation.${from}.${type}.${to}`
    );
    observations.push(observation);
    proposals.push(
      propose(
        {
          concepts: { [from]: {}, [to]: {} },
          relations: [{ from, type, to }],
          evidence: { [evidenceId]: { objectId: evidenceId } },
        },
        observation,
        evidenceId,
        confidenceOf(item)
      )
    );
  }
  for (let index = 0; index < bindings.length; index += 1) {
    const item = bindings[index];
    const concept = readString(item, 'concept');
    const evidenceId = readString(item, 'evidenceId');
    const requirements = stringList(item, 'requirements');
    if (!concept || !evidenceId || !requirements) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_PRODUCER_UNGROUNDED',
          `bindings[${index}]`,
          'A model binding needs a concept, evidence id, and requirements.'
        )
      );
      continue;
    }
    if (isReservedObjectKey(concept) || isReservedObjectKey(evidenceId)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_PRODUCER_OUTPUT_INVALID',
          `bindings[${index}]`,
          'Model binding identifiers must not use reserved keys.'
        )
      );
      continue;
    }
    const ground = grounded(
      evidenceId,
      item,
      catalog,
      diagnostics,
      `bindings[${index}]`
    );
    if (!ground.ok) continue;
    const binding: {
      concept: string;
      evidence: string;
      requirements: string[];
      validFrom?: string;
      validUntil?: string;
    } = {
      concept,
      evidence: evidenceId,
      requirements,
    };
    const quote = ground.excerpt;
    const rawValidFrom = ownProp(item, 'validFrom');
    if (typeof rawValidFrom === 'string') {
      if (!isRealDate(rawValidFrom) || !quote.includes(rawValidFrom)) {
        diagnostics.push(
          diagnostic(
            'warning',
            'CEG_PRODUCER_INCOMPLETE_REFERENCE',
            `bindings[${index}].validFrom`,
            'A model date was not present in the quoted evidence.'
          )
        );
      } else binding.validFrom = rawValidFrom;
    }
    const rawValidUntil = ownProp(item, 'validUntil');
    if (typeof rawValidUntil === 'string') {
      if (!isRealDate(rawValidUntil) || !quote.includes(rawValidUntil)) {
        diagnostics.push(
          diagnostic(
            'warning',
            'CEG_PRODUCER_INCOMPLETE_REFERENCE',
            `bindings[${index}].validUntil`,
            'A model date was not present in the quoted evidence.'
          )
        );
      } else binding.validUntil = rawValidUntil;
    }
    const rawAuthority = ownProp(item, 'authority');
    if (rawAuthority !== undefined) {
      const authorityText = String(rawAuthority);
      if (!quote.includes(authorityText)) {
        diagnostics.push(
          diagnostic(
            'warning',
            'CEG_PRODUCER_AUTHORITY_UNGROUNDED',
            `bindings[${index}].authority`,
            'Model authority was not copied. It is not evidence authority.'
          )
        );
      }
    }
    const observation = observe(
      evidenceId,
      ground.span,
      ground.excerpt,
      `model.binding.${concept}`
    );
    observations.push(observation);
    proposals.push(
      propose(
        {
          concepts: { [concept]: {} },
          evidence: { [evidenceId]: { objectId: evidenceId } },
          bindings: [binding],
          requirements,
        },
        observation,
        evidenceId,
        confidenceOf(item)
      )
    );
  }
  for (let index = 0; index < aliasesIn.length; index += 1) {
    const item = aliasesIn[index];
    const phrase = readString(item, 'phrase');
    const concept = readString(item, 'concept');
    if (!phrase || !concept) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_PRODUCER_OUTPUT_INVALID',
          `aliases[${index}]`,
          'An alias proposal needs a phrase and a concept.'
        )
      );
      continue;
    }
    const alias: CegAliasProposal = { phrase, concept };
    const evidenceId = readString(item, 'evidenceId');
    if (evidenceId) alias.evidenceId = evidenceId;
    aliases.push(alias);
  }
  if (diagnostics.some((item) => item.severity === 'error'))
    return { ok: false, diagnostics: sortDiagnostics(diagnostics) };
  const root = domainPack ? domainPackRoot(domainPack) : undefined;
  const configRoot = producerConfigRoot({
    producerId: MODEL_PRODUCER_ID,
    producerVersion: MODEL_PRODUCER_VERSION,
    limits: {
      autoAcceptModelOutput: false,
      modelId: model.id,
      modelVersion: model.version,
    },
  });
  const image = catalog
    ? {
        stateRoot: catalog.stateRoot,
        objectRoot: catalog.objectRoot,
        commitDigest: catalog.commitDigest,
        knowledgeRoot: catalog.knowledgeRoot,
      }
    : undefined;
  const run: CegProducerRun = {
    format: CEG_PRODUCER_RUN_FORMAT,
    producer: { id: MODEL_PRODUCER_ID, version: MODEL_PRODUCER_VERSION },
    fragment: emptySource(),
    diagnostics: sortDiagnostics(diagnostics),
    observations: observations.sort((left, right) =>
      compareText(left.id, right.id)
    ),
    proposals: proposals.sort((left, right) => compareText(left.id, right.id)),
    aliases,
    provenance: {
      producerId: MODEL_PRODUCER_ID,
      producerVersion: MODEL_PRODUCER_VERSION,
      ...packProvenance(domainPack, root),
      ...(image ? { image } : {}),
      configRoot,
      inputRoot: producerInputRoot({ configRoot, domainPackRoot: root, image }),
    },
  };
  return { ok: true, run: canonicalRun(run) };
}

function readModelIdentity(
  raw: unknown
): { id: string; version: string } | null {
  if (!isRecord(raw)) return null;
  try {
    const id = ownProp(raw, 'id');
    const version = ownProp(raw, 'version');
    if (
      typeof id !== 'string' ||
      id.length === 0 ||
      typeof version !== 'string' ||
      version.length === 0
    ) {
      return null;
    }
    return { id, version };
  } catch {
    return null;
  }
}

function propose(
  fragment: CegProposal['fragment'],
  observation: CegObservation,
  evidenceId: string,
  confidence: number | undefined
): CegProposal {
  const proposal: CegProposal = {
    id: '',
    state: 'PROPOSED',
    producerId: MODEL_PRODUCER_ID,
    producerVersion: MODEL_PRODUCER_VERSION,
    ruleId: observation.ruleId,
    evidenceId,
    observationId: observation.id,
    fragment,
  };
  if (confidence !== undefined) proposal.confidence = confidence;
  proposal.id = proposalId(proposal);
  return proposal;
}

function observe(
  evidenceId: string,
  span: { start: number; end: number } | null,
  excerpt: string,
  ruleId: string
): CegObservation {
  const observation: CegObservation = {
    id: '',
    evidenceId,
    producerId: MODEL_PRODUCER_ID,
    producerVersion: MODEL_PRODUCER_VERSION,
    ruleId,
    textDigest: textDigestOf(excerpt),
    excerpt,
    proposedConcepts: [],
    proposedRelations: [],
  };
  if (span) observation.span = span;
  observation.id = observationId(observation);
  return observation;
}

function grounded(
  evidenceId: string,
  item: Record<string, unknown>,
  catalog: EvidenceCatalog | undefined,
  diagnostics: CegDiagnostic[],
  path: string
):
  | { ok: true; span: { start: number; end: number } | null; excerpt: string }
  | { ok: false } {
  const rawSpan = ownProp(item, 'span');
  const span = rawSpan === undefined ? null : parseSpan(rawSpan);
  if (rawSpan !== undefined && !span) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_PRODUCER_OUTPUT_INVALID',
        path,
        'The evidence span must have non-negative integer start and end offsets with start <= end.'
      )
    );
    return { ok: false };
  }
  const rawQuote = ownProp(item, 'quote');
  if (rawQuote !== undefined && typeof rawQuote !== 'string') {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_PRODUCER_OUTPUT_INVALID',
        path,
        'quote must be a string when supplied.'
      )
    );
    return { ok: false };
  }
  const rawDigest = ownProp(item, 'quoteDigest');
  if (!catalog) {
    if (
      span &&
      typeof rawQuote === 'string' &&
      span.end - span.start !== rawQuote.length
    ) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_PRODUCER_OUTPUT_INVALID',
          path,
          'The quoted evidence does not match the span.'
        )
      );
      return { ok: false };
    }
    if (
      rawDigest !== undefined &&
      (typeof rawQuote !== 'string' || rawDigest !== textDigestOf(rawQuote))
    ) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_PRODUCER_OUTPUT_INVALID',
          path,
          'quoteDigest does not match the quote.'
        )
      );
      return { ok: false };
    }
    return {
      ok: true,
      span,
      excerpt: typeof rawQuote === 'string' ? rawQuote : '',
    };
  }
  const object = catalog.objects.find(
    (candidate) => candidate.id === evidenceId
  );
  if (!object) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_EVIDENCE_NOT_FOUND',
        path,
        'Model output names evidence that is not in the image.'
      )
    );
    return { ok: false };
  }
  if (
    span &&
    (span.start < 0 || span.end < span.start || span.end > object.text.length)
  ) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_PRODUCER_OUTPUT_INVALID',
        path,
        'The evidence span does not fit the object text.'
      )
    );
    return { ok: false };
  }
  const slice = span ? object.text.slice(span.start, span.end) : undefined;
  if (typeof rawQuote === 'string') {
    if (slice !== undefined && slice !== rawQuote) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_PRODUCER_OUTPUT_INVALID',
          path,
          'The quoted evidence does not match the span.'
        )
      );
      return { ok: false };
    }
    if (slice === undefined && !object.text.includes(rawQuote)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_PRODUCER_UNGROUNDED',
          path,
          'The quote was not found in the evidence text.'
        )
      );
      return { ok: false };
    }
  }
  if (rawDigest !== undefined) {
    const digestSource = typeof rawQuote === 'string' ? rawQuote : slice;
    if (
      digestSource === undefined ||
      rawDigest !== textDigestOf(digestSource)
    ) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_PRODUCER_OUTPUT_INVALID',
          path,
          'quoteDigest does not match the quote.'
        )
      );
      return { ok: false };
    }
  }
  const excerpt = typeof rawQuote === 'string' ? rawQuote : (slice ?? '');
  return { ok: true, span, excerpt };
}

function parseSpan(span: unknown): { start: number; end: number } | null {
  if (!isRecord(span)) return null;
  try {
    const start = ownProp(span, 'start');
    const end = ownProp(span, 'end');
    if (typeof start !== 'number' || typeof end !== 'number') return null;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) {
      return null;
    }
    const normStart = Object.is(start, -0) ? 0 : start;
    const normEnd = Object.is(end, -0) ? 0 : end;
    if (normStart < 0 || normEnd < normStart) return null;
    return { start: normStart, end: normEnd };
  } catch {
    return null;
  }
}

function confidenceOf(item: Record<string, unknown>): number | undefined {
  const confidence = ownProp(item, 'confidence');
  if (typeof confidence !== 'number' || !Number.isFinite(confidence))
    return undefined;
  return Object.is(confidence, -0) ? 0 : confidence;
}

function arrayOf(
  value: unknown,
  path: string,
  diagnostics: CegDiagnostic[]
): Array<Record<string, unknown>> | null {
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(value);
  } catch {
    isArr = false;
  }
  if (!isArr) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_PRODUCER_OUTPUT_INVALID',
        path,
        `${path} must be an array.`
      )
    );
    return null;
  }
  const arr = value as unknown[];
  const rows: Array<Record<string, unknown>> = [];
  try {
    const len = arr.length;
    if (
      typeof len !== 'number' ||
      !Number.isSafeInteger(len) ||
      len < 0 ||
      Object.is(len, -0)
    ) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_PRODUCER_OUTPUT_INVALID',
          path,
          `${path} length is invalid.`
        )
      );
      return null;
    }
    if (Object.keys(arr).length < len) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_PRODUCER_OUTPUT_INVALID',
          path,
          `${path} must not be sparse.`
        )
      );
      return null;
    }
    for (let index = 0; index < len; index += 1) {
      if (!REFLECT_APPLY(HAS_OWN, arr, [index])) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_PRODUCER_OUTPUT_INVALID',
            `${path}[${index}]`,
            'Expected an object.'
          )
        );
        continue;
      }
      const item = arr[index];
      if (arr.length !== len) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_PRODUCER_OUTPUT_INVALID',
            path,
            `${path} length mutated during traversal.`
          )
        );
        return null;
      }
      if (!isRecord(item)) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_PRODUCER_OUTPUT_INVALID',
            `${path}[${index}]`,
            'Expected an object.'
          )
        );
        continue;
      }
      const snapped = snapshotRow(item);
      if (!snapped) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_PRODUCER_OUTPUT_INVALID',
            `${path}[${index}]`,
            'Could not read proposal entry.'
          )
        );
        continue;
      }
      rows.push(snapped);
    }
  } catch {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_PRODUCER_OUTPUT_INVALID',
        path,
        `${path} could not be read.`
      )
    );
    return null;
  }
  return rows;
}

function ownProp(record: Record<string, unknown>, key: string): unknown {
  return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
}

function readString(
  item: Record<string, unknown> | null,
  key: string
): string | null {
  if (!item) return null;
  const value = ownProp(item, key);
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function stringList(
  item: Record<string, unknown> | null,
  key: string
): string[] | null {
  if (!item) return null;
  const raw = ownProp(item, key);
  if (!ARRAY_IS_ARRAY(raw)) return null;
  try {
    const len = raw.length;
    if (
      typeof len !== 'number' ||
      !Number.isSafeInteger(len) ||
      len < 0 ||
      Object.is(len, -0)
    )
      return null;
    if (Object.keys(raw).length < len) return null;
    const values: string[] = [];
    for (let i = 0; i < len; i += 1) {
      if (!REFLECT_APPLY(HAS_OWN, raw, [i])) return null;
      const value = raw[i];
      if (raw.length !== len) return null;
      if (typeof value !== 'string' || value.length === 0) return null;
      values.push(value);
    }
    return values;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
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
