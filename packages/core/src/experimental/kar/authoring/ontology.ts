import { canonicalize } from '../canonicalize.js';
import type { KarImageInput } from '../v5.js';
import { openEvidenceCatalog, resolveEvidenceSelector, type EvidenceCatalog } from './catalog.js';
import { CEG_IMPORT_MAP_FORMAT } from './constants.js';
import { diagnostic, sortDiagnostics, type CegDiagnostic } from './diagnostics.js';
import { CEG_ONTOLOGY_MAP_FORMAT, CEG_PRODUCER_RUN_FORMAT, ONTOLOGY_PRODUCER_ID, ONTOLOGY_PRODUCER_VERSION, domainPackRoot, type DomainPackV1 } from './domain.js';
import { importJsonGraph } from './import-json.js';
import type { CegEvidenceSelector, CegSourceV1 } from './model.js';
import {
  canonicalRun,
  emptySource,
  observationId,
  packProvenance,
  producerConfigRoot,
  producerInputRoot,
  proposalId,
  relationConflicts,
  textDigestOf,
  type CegObservation,
  type CegProducerRun,
  type CegProposal,
  type ProposalState,
} from './proposals.js';

export function createOntologyCegProducer(options: { ontology: unknown; mapping: unknown; auto?: boolean }): {
  id: string;
  version: string;
  produce(input?: { image?: KarImageInput }): Promise<CegSourceV1>;
} {
  if (!isRecord(options)) {
    throw new Error('Ontology producer options must be an object.');
  }
  const ontology = own(options, 'ontology');
  const mapping = own(options, 'mapping');
  const auto = own(options, 'auto') === true;
  return {
    id: ONTOLOGY_PRODUCER_ID,
    version: ONTOLOGY_PRODUCER_VERSION,
    async produce(input) {
      if (input !== undefined && !isRecord(input)) {
        throw new Error('CEG_PRODUCER_OUTPUT_INVALID');
      }
      const image = input ? (own(input, 'image') as KarImageInput | undefined) : undefined;
      const ran = runOntologyProducer({ ontology, mapping, image, auto });
      if (!ran.ok) throw new Error(ran.diagnostics.map((item) => item.code).join(','));
      return ran.run.fragment;
    },
  };
}

export function runOntologyProducer(input: {
  ontology: unknown;
  mapping: unknown;
  image?: KarImageInput;
  catalog?: EvidenceCatalog;
  domainPack?: DomainPackV1;
  auto?: boolean;
}): { ok: true; run: CegProducerRun } | { ok: false; diagnostics: CegDiagnostic[] } {
  if (!isRecord(input)) {
    return {
      ok: false,
      diagnostics: [diagnostic('error', 'CEG_PRODUCER_OUTPUT_INVALID', '', 'Ontology producer input must be an object.')],
    };
  }
  const inputOntology = own(input, 'ontology');
  const inputMapping = own(input, 'mapping');
  const inputImage = own(input, 'image') as KarImageInput | undefined;
  const inputCatalog = own(input, 'catalog');
  const inputDomainPack = own(input, 'domainPack') as DomainPackV1 | undefined;
  const inputAuto = own(input, 'auto') === true;

  const mapping = normalizeMapping(inputMapping);
  if (!mapping.ok) return mapping;
  const imported = importJsonGraph(inputOntology, mapping.value);
  if (!imported.ok) return imported;
  let opened: { ok: true; catalog: EvidenceCatalog } | { ok: false; diagnostics: CegDiagnostic[] } | null = null;
  if (inputCatalog !== undefined) {
    if (!isValidCatalog(inputCatalog)) {
      return {
        ok: false,
        diagnostics: [diagnostic('error', 'CEG_PRODUCER_OUTPUT_INVALID', 'catalog', 'Evidence catalog must have objects and root digests.')],
      };
    }
    opened = { ok: true as const, catalog: inputCatalog };
  } else if (inputImage !== undefined) {
    opened = openEvidenceCatalog(inputImage);
  }
  if (inputImage !== undefined && opened && !opened.ok) return opened;
  const diagnostics = [...imported.diagnostics];
  const source = imported.source;
  if (opened && opened.ok) {
    for (const [alias, selector] of Object.entries(source.evidence)) {
      const resolved = resolveEvidenceSelector(selector, opened.catalog, `evidence.${alias}`);
      if (!resolved.ok) diagnostics.push(resolved.diagnostic);
    }
  }
  if (diagnostics.some((item) => item.severity === 'error')) return { ok: false, diagnostics: sortDiagnostics(diagnostics) };
  const state: ProposalState = inputAuto ? 'ACCEPTED' : 'NEEDS_REVIEW';
  const observations: CegObservation[] = [];
  const proposals: CegProposal[] = [];
  for (const [alias, selector] of Object.entries(source.evidence).sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)) {
    const evidenceId = selectorObjectId(selector) ?? alias;
    const observation = baseObservation(evidenceId, `ontology.evidence.${alias}`, selector);
    observations.push(observation);
  }
  for (const name of Object.keys(source.concepts).sort()) {
    proposals.push(proposalFor({ concepts: { [name]: source.concepts[name] ?? {} } }, state, `ontology.concept.${name}`, undefined));
  }
  for (const relation of source.relations) {
    proposals.push(proposalFor({ relations: [relation] }, state, `ontology.relation.${relation.from}.${relation.type}.${relation.to}`, undefined));
  }
  for (const binding of source.bindings) {
    const selector = hasOwn(source.evidence, binding.evidence) ? source.evidence[binding.evidence] : undefined;
    const concept = hasOwn(source.concepts, binding.concept) ? (source.concepts[binding.concept] ?? {}) : {};
    const evidenceId = selectorObjectId(selector) ?? binding.evidence;
    const observation = observations.find((item) => item.evidenceId === evidenceId) ?? baseObservation(evidenceId, `ontology.binding.${binding.concept}`, { objectId: evidenceId });
    if (!observations.includes(observation)) observations.push(observation);
    proposals.push(proposalFor({
      concepts: { [binding.concept]: concept },
      evidence: { [binding.evidence]: selector ?? { objectId: evidenceId } },
      bindings: [binding],
      requirements: [...binding.requirements],
    }, state, `ontology.binding.${binding.concept}`, observation.id, evidenceId));
  }
  diagnostics.push(...relationConflicts(source.relations));
  const accepted = state === 'ACCEPTED' ? source : emptySource();
  const root = inputDomainPack ? domainPackRoot(inputDomainPack) : undefined;
  const configRoot = producerConfigRoot({
    producerId: ONTOLOGY_PRODUCER_ID,
    producerVersion: ONTOLOGY_PRODUCER_VERSION,
    limits: { auto: inputAuto },
  });
  const image = opened && opened.ok ? {
    stateRoot: opened.catalog.stateRoot,
    objectRoot: opened.catalog.objectRoot,
    commitDigest: opened.catalog.commitDigest,
    knowledgeRoot: opened.catalog.knowledgeRoot,
  } : undefined;
  const run: CegProducerRun = {
    format: CEG_PRODUCER_RUN_FORMAT,
    producer: { id: ONTOLOGY_PRODUCER_ID, version: ONTOLOGY_PRODUCER_VERSION },
    fragment: accepted,
    diagnostics: sortDiagnostics(diagnostics),
    observations: observations.sort((left, right) => left.id < right.id ? -1 : left.id > right.id ? 1 : 0),
    proposals: proposals.sort((left, right) => left.id < right.id ? -1 : left.id > right.id ? 1 : 0),
    provenance: {
      producerId: ONTOLOGY_PRODUCER_ID,
      producerVersion: ONTOLOGY_PRODUCER_VERSION,
      ...packProvenance(inputDomainPack, root),
      ...(image ? { image } : {}),
      configRoot,
      inputRoot: producerInputRoot({ configRoot, domainPackRoot: root, image }),
    },
  };
  return { ok: true, run: canonicalRun(run) };
}

function proposalFor(fragment: CegProposal['fragment'], state: ProposalState, ruleId: string, observationId?: string, evidenceId?: string): CegProposal {
  const proposal: CegProposal = {
    id: '',
    state,
    producerId: ONTOLOGY_PRODUCER_ID,
    producerVersion: ONTOLOGY_PRODUCER_VERSION,
    ruleId,
    fragment,
  };
  if (observationId) proposal.observationId = observationId;
  if (evidenceId) proposal.evidenceId = evidenceId;
  proposal.id = proposalId(proposal);
  return proposal;
}

function baseObservation(evidenceId: string, ruleId: string, selector: CegEvidenceSelector): CegObservation {
  const excerpt = canonicalize(selector);
  const observation: CegObservation = {
    id: '',
    evidenceId,
    producerId: ONTOLOGY_PRODUCER_ID,
    producerVersion: ONTOLOGY_PRODUCER_VERSION,
    ruleId,
    textDigest: textDigestOf(excerpt),
    excerpt,
  };
  observation.id = observationId(observation);
  return observation;
}

function hasOwn(record: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function own(record: Record<string, unknown>, key: string): unknown {
  return hasOwn(record, key) ? record[key] : undefined;
}

function isValidCatalog(value: unknown): value is EvidenceCatalog {
  if (!isRecord(value)) return false;
  return (
    Array.isArray(own(value, 'objects')) &&
    typeof own(value, 'stateRoot') === 'string' &&
    typeof own(value, 'objectRoot') === 'string' &&
    typeof own(value, 'commitDigest') === 'string' &&
    typeof own(value, 'knowledgeRoot') === 'string'
  );
}

function selectorObjectId(selector: CegEvidenceSelector | undefined): string | undefined {
  if (!isRecord(selector)) return undefined;
  const id = own(selector, 'objectId');
  return typeof id === 'string' && id.length > 0 ? id : undefined;
}

function normalizeMapping(value: unknown): { ok: true; value: unknown } | { ok: false; diagnostics: CegDiagnostic[] } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { ok: false, diagnostics: [diagnostic('error', 'CEG_PRODUCER_OUTPUT_INVALID', 'mapping', 'Ontology mapping must be an object.')] };
  }
  const record = value as Record<string, unknown>;
  const format = hasOwn(record, 'format') ? record.format : undefined;
  if (format !== CEG_ONTOLOGY_MAP_FORMAT && format !== CEG_IMPORT_MAP_FORMAT) {
    return { ok: false, diagnostics: [diagnostic('error', 'CEG_PRODUCER_OUTPUT_INVALID', 'mapping.format', 'Mapping format must be ceg-ontology-map-1.')] };
  }
  const normalized: Record<string, unknown> = Object.create(null);
  for (const key of Object.keys(record)) {
    if (key !== 'format') normalized[key] = record[key];
  }
  normalized.format = CEG_IMPORT_MAP_FORMAT;
  return { ok: true, value: normalized };
}
