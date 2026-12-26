import { canonicalize } from '../canonicalize.js';
import type { EvidenceCatalog } from './catalog.js';
import { diagnostic, isReservedObjectKey, sortDiagnostics, type CegDiagnostic } from './diagnostics.js';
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

export function validateModelProposals(input: {
  output: unknown;
  catalog?: EvidenceCatalog;
  domainPack?: DomainPackV1;
  model?: { id: string; version: string };
}): { ok: true; run: CegProducerRun } | { ok: false; diagnostics: CegDiagnostic[] } {
  const diagnostics: CegDiagnostic[] = [];
  const output = isRecord(input) ? ownProp(input, 'output') : undefined;
  if (!isRecord(output) || ownProp(output, 'format') !== CEG_MODEL_PROPOSALS_FORMAT) {
    return { ok: false, diagnostics: [diagnostic('error', 'CEG_PRODUCER_OUTPUT_INVALID', '', 'Model output must be ceg-model-proposals-1.')] };
  }
  const rawModel = ownProp(output, 'model');
  const model = isRecord(rawModel) && typeof ownProp(rawModel, 'id') === 'string' && typeof ownProp(rawModel, 'version') === 'string'
    ? { id: ownProp(rawModel, 'id') as string, version: ownProp(rawModel, 'version') as string }
    : input.model;
  if (!model) diagnostics.push(diagnostic('error', 'CEG_PRODUCER_OUTPUT_INVALID', 'model', 'Model output needs a model id and version.'));
  const concepts = arrayOf(ownProp(output, 'concepts'), 'concepts', diagnostics);
  const relations = arrayOf(ownProp(output, 'relations'), 'relations', diagnostics);
  const bindings = arrayOf(ownProp(output, 'bindings'), 'bindings', diagnostics);
  const rawAliases = ownProp(output, 'aliases');
  const aliasesIn = arrayOf(rawAliases === undefined ? [] : rawAliases, 'aliases', diagnostics);
  if (diagnostics.some((item) => item.severity === 'error') || !model || !concepts || !relations || !bindings || !aliasesIn) {
    return { ok: false, diagnostics: sortDiagnostics(diagnostics) };
  }
  const vocabulary = new Set(input.domainPack?.relations ?? []);
  const knownConcepts = new Set<string>();
  const proposals: CegProposal[] = [];
  const observations: CegObservation[] = [];
  const aliases: CegAliasProposal[] = [];
  for (const [index, item] of concepts.entries()) {
    const name = readString(item, 'name');
    const evidenceId = readString(item, 'evidenceId');
    if (!name || !evidenceId) {
      diagnostics.push(diagnostic('error', 'CEG_PRODUCER_UNGROUNDED', `concepts[${index}]`, 'A model concept needs a name and an evidence id.'));
      continue;
    }
    if (isReservedObjectKey(name) || isReservedObjectKey(evidenceId)) {
      diagnostics.push(diagnostic('error', 'CEG_PRODUCER_OUTPUT_INVALID', `concepts[${index}]`, 'Model concept identifiers must not use reserved keys.'));
      continue;
    }
    if (!grounded(evidenceId, item, input.catalog, diagnostics, `concepts[${index}]`)) continue;
    knownConcepts.add(name);
    const observation = observe(evidenceId, item, `model.concept.${name}`, input.catalog);
    observations.push(observation);
    proposals.push(propose({ concepts: { [name]: {} } }, observation, evidenceId, undefined));
  }
  for (const [index, item] of relations.entries()) {
    const from = readString(item, 'from');
    const type = readString(item, 'type');
    const to = readString(item, 'to');
    const evidenceId = readString(item, 'evidenceId');
    if (!from || !type || !to || !evidenceId) {
      diagnostics.push(diagnostic('error', 'CEG_PRODUCER_UNGROUNDED', `relations[${index}]`, 'A model relation needs endpoints, a type, and an evidence id.'));
      continue;
    }
    if (isReservedObjectKey(from) || isReservedObjectKey(to) || isReservedObjectKey(evidenceId)) {
      diagnostics.push(diagnostic('error', 'CEG_PRODUCER_OUTPUT_INVALID', `relations[${index}]`, 'Model relation identifiers must not use reserved keys.'));
      continue;
    }
    if (input.domainPack && !vocabulary.has(type)) {
      diagnostics.push(diagnostic('error', 'CEG_PRODUCER_RELATION_UNKNOWN', `relations[${index}]`, `Relation "${type}" is outside the domain vocabulary.`));
      continue;
    }
    if (!grounded(evidenceId, item, input.catalog, diagnostics, `relations[${index}]`)) continue;
    knownConcepts.add(from);
    knownConcepts.add(to);
    const observation = observe(evidenceId, item, `model.relation.${from}.${type}.${to}`, input.catalog);
    observations.push(observation);
    proposals.push(propose({
      concepts: { [from]: {}, [to]: {} },
      relations: [{ from, type, to }],
      evidence: { [evidenceId]: { objectId: evidenceId } },
    }, observation, evidenceId, confidenceOf(item)));
  }
  for (const [index, item] of bindings.entries()) {
    const concept = readString(item, 'concept');
    const evidenceId = readString(item, 'evidenceId');
    const requirements = stringList(item, 'requirements');
    if (!concept || !evidenceId || !requirements) {
      diagnostics.push(diagnostic('error', 'CEG_PRODUCER_UNGROUNDED', `bindings[${index}]`, 'A model binding needs a concept, evidence id, and requirements.'));
      continue;
    }
    if (isReservedObjectKey(concept) || isReservedObjectKey(evidenceId)) {
      diagnostics.push(diagnostic('error', 'CEG_PRODUCER_OUTPUT_INVALID', `bindings[${index}]`, 'Model binding identifiers must not use reserved keys.'));
      continue;
    }
    if (!grounded(evidenceId, item, input.catalog, diagnostics, `bindings[${index}]`)) continue;
    const binding: { concept: string; evidence: string; requirements: string[]; validFrom?: string; validUntil?: string } = {
      concept,
      evidence: evidenceId,
      requirements,
    };
    const quote = quoteText(item, input.catalog, evidenceId);
    if (typeof item.validFrom === 'string') {
      if (!isRealDate(item.validFrom) || !quote.includes(item.validFrom)) {
        diagnostics.push(diagnostic('warning', 'CEG_PRODUCER_INCOMPLETE_REFERENCE', `bindings[${index}].validFrom`, 'A model date was not present in the quoted evidence.'));
      } else binding.validFrom = item.validFrom;
    }
    if (typeof item.validUntil === 'string') {
      if (!isRealDate(item.validUntil) || !quote.includes(item.validUntil)) {
        diagnostics.push(diagnostic('warning', 'CEG_PRODUCER_INCOMPLETE_REFERENCE', `bindings[${index}].validUntil`, 'A model date was not present in the quoted evidence.'));
      } else binding.validUntil = item.validUntil;
    }
    if (item.authority !== undefined) {
      const authorityText = String(item.authority);
      if (!quote.includes(authorityText)) {
        diagnostics.push(diagnostic('warning', 'CEG_PRODUCER_AUTHORITY_UNGROUNDED', `bindings[${index}].authority`, 'Model authority was not copied. It is not evidence authority.'));
      }
    }
    const observation = observe(evidenceId, item, `model.binding.${concept}`, input.catalog);
    observations.push(observation);
    proposals.push(propose({
      concepts: { [concept]: {} },
      evidence: { [evidenceId]: { objectId: evidenceId } },
      bindings: [binding],
      requirements,
    }, observation, evidenceId, confidenceOf(item)));
  }
  for (const [index, item] of aliasesIn.entries()) {
    const phrase = readString(item, 'phrase');
    const concept = readString(item, 'concept');
    if (!phrase || !concept) {
      diagnostics.push(diagnostic('error', 'CEG_PRODUCER_OUTPUT_INVALID', `aliases[${index}]`, 'An alias proposal needs a phrase and a concept.'));
      continue;
    }
    const alias: CegAliasProposal = { phrase, concept };
    const evidenceId = readString(item, 'evidenceId');
    if (evidenceId) alias.evidenceId = evidenceId;
    aliases.push(alias);
  }
  if (diagnostics.some((item) => item.severity === 'error')) return { ok: false, diagnostics: sortDiagnostics(diagnostics) };
  const root = input.domainPack ? domainPackRoot(input.domainPack) : undefined;
  const configRoot = producerConfigRoot({
    producerId: MODEL_PRODUCER_ID,
    producerVersion: MODEL_PRODUCER_VERSION,
    limits: { autoAcceptModelOutput: false, modelId: model.id, modelVersion: model.version },
  });
  const image = input.catalog ? {
    stateRoot: input.catalog.stateRoot,
    objectRoot: input.catalog.objectRoot,
    commitDigest: input.catalog.commitDigest,
    knowledgeRoot: input.catalog.knowledgeRoot,
  } : undefined;
  const run: CegProducerRun = {
    format: CEG_PRODUCER_RUN_FORMAT,
    producer: { id: MODEL_PRODUCER_ID, version: MODEL_PRODUCER_VERSION },
    fragment: emptySource(),
    diagnostics: sortDiagnostics(diagnostics),
    observations: observations.sort((left, right) => compareText(left.id, right.id)),
    proposals: proposals.sort((left, right) => compareText(left.id, right.id)),
    aliases,
    provenance: {
      producerId: MODEL_PRODUCER_ID,
      producerVersion: MODEL_PRODUCER_VERSION,
      ...packProvenance(input.domainPack, root),
      ...(image ? { image } : {}),
      configRoot,
      inputRoot: producerInputRoot({ configRoot, domainPackRoot: root, image }),
    },
  };
  return { ok: true, run: canonicalRun(run) };
}

function propose(fragment: CegProposal['fragment'], observation: CegObservation, evidenceId: string, confidence: number | undefined): CegProposal {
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

function observe(evidenceId: string, item: Record<string, unknown>, ruleId: string, catalog: EvidenceCatalog | undefined): CegObservation {
  const span = spanOf(item);
  const excerpt = quoteText(item, catalog, evidenceId);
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

function grounded(evidenceId: string, item: Record<string, unknown>, catalog: EvidenceCatalog | undefined, diagnostics: CegDiagnostic[], path: string): boolean {
  const rawSpan = ownProp(item, 'span');
  const span = spanOf(item);
  if (rawSpan !== undefined && !span) {
    diagnostics.push(diagnostic('error', 'CEG_PRODUCER_OUTPUT_INVALID', path, 'The evidence span must have non-negative integer start and end offsets with start <= end.'));
    return false;
  }
  const rawQuote = ownProp(item, 'quote');
  if (rawQuote !== undefined && typeof rawQuote !== 'string') {
    diagnostics.push(diagnostic('error', 'CEG_PRODUCER_OUTPUT_INVALID', path, 'quote must be a string when supplied.'));
    return false;
  }
  const rawDigest = ownProp(item, 'quoteDigest');
  if (!catalog) {
    if (span && typeof rawQuote === 'string' && span.end - span.start !== rawQuote.length) {
      diagnostics.push(diagnostic('error', 'CEG_PRODUCER_OUTPUT_INVALID', path, 'The quoted evidence does not match the span.'));
      return false;
    }
    if (rawDigest !== undefined && (typeof rawQuote !== 'string' || rawDigest !== textDigestOf(rawQuote))) {
      diagnostics.push(diagnostic('error', 'CEG_PRODUCER_OUTPUT_INVALID', path, 'quoteDigest does not match the quote.'));
      return false;
    }
    return true;
  }
  const object = catalog.objects.find((candidate) => candidate.id === evidenceId);
  if (!object) {
    diagnostics.push(diagnostic('error', 'CEG_EVIDENCE_NOT_FOUND', path, 'Model output names evidence that is not in the image.'));
    return false;
  }
  if (span && (span.start < 0 || span.end < span.start || span.end > object.text.length)) {
    diagnostics.push(diagnostic('error', 'CEG_PRODUCER_OUTPUT_INVALID', path, 'The evidence span does not fit the object text.'));
    return false;
  }
  const slice = span ? object.text.slice(span.start, span.end) : undefined;
  if (typeof rawQuote === 'string') {
    if (slice !== undefined && slice !== rawQuote) {
      diagnostics.push(diagnostic('error', 'CEG_PRODUCER_OUTPUT_INVALID', path, 'The quoted evidence does not match the span.'));
      return false;
    }
    if (slice === undefined && !object.text.includes(rawQuote)) {
      diagnostics.push(diagnostic('error', 'CEG_PRODUCER_UNGROUNDED', path, 'The quote was not found in the evidence text.'));
      return false;
    }
  }
  if (rawDigest !== undefined) {
    const digestSource = typeof rawQuote === 'string' ? rawQuote : slice;
    if (digestSource === undefined || rawDigest !== textDigestOf(digestSource)) {
      diagnostics.push(diagnostic('error', 'CEG_PRODUCER_OUTPUT_INVALID', path, 'quoteDigest does not match the quote.'));
      return false;
    }
  }
  return true;
}

function quoteText(item: Record<string, unknown>, catalog: EvidenceCatalog | undefined, evidenceId: string): string {
  const quote = ownProp(item, 'quote');
  if (typeof quote === 'string') return quote;
  const object = catalog?.objects.find((candidate) => candidate.id === evidenceId);
  const span = spanOf(item);
  if (object && span) return object.text.slice(span.start, span.end);
  return '';
}

function spanOf(item: Record<string, unknown>): { start: number; end: number } | null {
  const span = ownProp(item, 'span');
  if (!isRecord(span)) return null;
  const start = ownProp(span, 'start');
  const end = ownProp(span, 'end');
  if (typeof start !== 'number' || typeof end !== 'number') return null;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) return null;
  if (start < 0 || end < start) return null;
  return { start: start === 0 ? 0 : start, end: end === 0 ? 0 : end };
}

function confidenceOf(item: Record<string, unknown>): number | undefined {
  const confidence = ownProp(item, 'confidence');
  if (typeof confidence !== 'number' || !Number.isFinite(confidence)) return undefined;
  return confidence;
}

function arrayOf(value: unknown, path: string, diagnostics: CegDiagnostic[]): Array<Record<string, unknown>> | null {
  if (!Array.isArray(value)) {
    diagnostics.push(diagnostic('error', 'CEG_PRODUCER_OUTPUT_INVALID', path, `${path} must be an array.`));
    return null;
  }
  const rows: Array<Record<string, unknown>> = [];
  for (let index = 0; index < value.length; index += 1) {
    if (!Object.prototype.hasOwnProperty.call(value, index)) {
      diagnostics.push(diagnostic('error', 'CEG_PRODUCER_OUTPUT_INVALID', `${path}[${index}]`, 'Sparse array entries are not allowed.'));
      continue;
    }
    const item = value[index];
    if (!isRecord(item)) {
      diagnostics.push(diagnostic('error', 'CEG_PRODUCER_OUTPUT_INVALID', `${path}[${index}]`, 'Expected an object.'));
      continue;
    }
    rows.push(item);
  }
  return rows;
}

function ownProp(record: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key) ? record[key] : undefined;
}

function readString(item: Record<string, unknown> | null, key: string): string | null {
  if (!item) return null;
  const value = ownProp(item, key);
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function stringList(item: Record<string, unknown> | null, key: string): string[] | null {
  if (!item) return null;
  const raw = ownProp(item, key);
  if (!Array.isArray(raw)) return null;
  const values: string[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    if (!Object.prototype.hasOwnProperty.call(raw, i)) return null;
    const value = raw[i];
    if (typeof value !== 'string' || value.length === 0) return null;
    values.push(value);
  }
  return values;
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

function isRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}
