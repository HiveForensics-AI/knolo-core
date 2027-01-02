import { canonicalize, digest } from '../canonicalize.js';
import { CEG_SOURCE_VERSION } from './constants.js';
import {
  CEG_DECISIONS_FORMAT,
  CEG_PRODUCER_RUN_FORMAT,
  compareText,
  type DomainPackV1,
} from './domain.js';
import { diagnostic, sortDiagnostics, type CegDiagnostic } from './diagnostics.js';
import {
  canonicalCegSource,
  type CegBindingSource,
  type CegEvidenceSelector,
  type CegRelationSource,
  type CegSourceFragment,
  type CegSourceV1,
} from './model.js';

export const PROPOSAL_STATES = Object.freeze(['PROPOSED', 'ACCEPTED', 'REJECTED', 'NEEDS_REVIEW'] as const);
const INTERNAL_PROPOSAL_STATES: ReadonlySet<string> = new Set(PROPOSAL_STATES);
export type ProposalState = (typeof PROPOSAL_STATES)[number];

export type CegObservation = {
  id: string;
  evidenceId: string;
  producerId: string;
  producerVersion: string;
  ruleId?: string;
  span?: { start: number; end: number };
  textDigest?: string;
  excerpt?: string;
  proposedConcepts?: string[];
  proposedRelations?: CegRelationSource[];
  /** Set only when the Domain Pack rule declares a policy class. */
  policyClass?: 'AUTO_ACCEPT' | 'NEEDS_REVIEW' | 'OBSERVATION_ONLY';
  /** Stable reason code from the rule. Not a probability and not KAR authority. */
  reason?: string;
};

export type CegAliasProposal = {
  phrase: string;
  concept: string;
  evidenceId?: string;
};

export type CegProposal = {
  id: string;
  state: ProposalState;
  producerId: string;
  producerVersion: string;
  ruleId?: string;
  evidenceId?: string;
  observationId?: string;
  /** Model confidence stays here. It is not EvidenceBinding.authority. */
  confidence?: number;
  policyClass?: 'AUTO_ACCEPT' | 'NEEDS_REVIEW' | 'OBSERVATION_ONLY';
  /** Stable reason code from the rule. Not a probability and not KAR authority. */
  reason?: string;
  fragment: CegSourceFragment;
};

export type CegProducerProvenance = {
  producerId: string;
  producerVersion: string;
  domainPackId?: string;
  domainPackVersion?: string;
  domainPackRoot?: string;
  image?: {
    stateRoot: string;
    objectRoot: string;
    commitDigest: string;
    knowledgeRoot: string;
  };
  configRoot: string;
  inputRoot: string;
};

export type CegProducerRun = {
  format: typeof CEG_PRODUCER_RUN_FORMAT;
  producer: { id: string; version: string };
  fragment: CegSourceV1;
  diagnostics: CegDiagnostic[];
  observations: CegObservation[];
  proposals: CegProposal[];
  aliases?: CegAliasProposal[];
  provenance: CegProducerProvenance;
};

const SUPPORT = new Set(['permits', 'requires', 'supports']);
const OPPOSITION = new Set(['prohibits', 'contradicts']);

export function observationId(parts: {
  evidenceId: string;
  producerId: string;
  producerVersion: string;
  ruleId?: string;
  span?: { start: number; end: number };
  textDigest?: string;
}): string {
  return digest({
    domain: 'ceg-observation-v1',
    evidenceId: parts.evidenceId,
    producerId: parts.producerId,
    producerVersion: parts.producerVersion,
    ruleId: parts.ruleId ?? null,
    start: parts.span?.start ?? null,
    end: parts.span?.end ?? null,
    textDigest: parts.textDigest ?? null,
  });
}

export function textDigestOf(text: string): string {
  return digest({ domain: 'ceg-span-v1', text });
}

export function proposalId(parts: {
  producerId: string;
  producerVersion: string;
  ruleId?: string;
  evidenceId?: string;
  observationId?: string;
  fragment: CegSourceFragment;
}): string {
  return digest({
    domain: 'ceg-proposal-v1',
    producerId: parts.producerId,
    producerVersion: parts.producerVersion,
    ruleId: parts.ruleId ?? null,
    evidenceId: parts.evidenceId ?? null,
    observationId: parts.observationId ?? null,
    fragment: canonicalFragment(parts.fragment),
  });
}

export function producerConfigRoot(parts: { producerId: string; producerVersion: string; limits: unknown }): string {
  return digest({
    format: 'ceg-producer-config-1',
    producer: parts.producerId,
    version: parts.producerVersion,
    limits: parts.limits,
  });
}

export function producerInputRoot(parts: {
  configRoot: string;
  domainPackRoot?: string;
  image?: CegProducerProvenance['image'];
}): string {
  return digest({
    format: 'ceg-producer-input-1',
    configRoot: parts.configRoot,
    domainPackRoot: parts.domainPackRoot ?? null,
    stateRoot: parts.image?.stateRoot ?? null,
    objectRoot: parts.image?.objectRoot ?? null,
    commitDigest: parts.image?.commitDigest ?? null,
    knowledgeRoot: parts.image?.knowledgeRoot ?? null,
  });
}

export function emptySource(): CegSourceV1 {
  return canonicalCegSource({
    format: CEG_SOURCE_VERSION,
    concepts: {},
    evidence: {},
    relations: [],
    bindings: [],
    requirements: [],
  });
}

export function mergeProducerFragments(parts: readonly CegSourceFragment[]): { source: CegSourceV1; diagnostics: CegDiagnostic[] } {
  const diagnostics: CegDiagnostic[] = [];
  const concepts: CegSourceV1['concepts'] = {};
  const evidence: CegSourceV1['evidence'] = {};
  const relations: CegRelationSource[] = [];
  const bindings: CegBindingSource[] = [];
  const requirements: string[] = [];
  const relationKeys = new Set<string>();
  const bindingKeys = new Set<string>();
  const ordered = [...parts].sort((left, right) => compareText(canonicalize(canonicalFragment(left)), canonicalize(canonicalFragment(right))));
  for (const part of ordered) {
    for (const name of Object.keys(part.concepts ?? {}).sort(compareText)) {
      const incoming = part.concepts?.[name] ?? {};
      const current = concepts[name];
      if (!current) {
        concepts[name] = { ...incoming };
        continue;
      }
      if ((current.label ?? '') !== (incoming.label ?? '') || (current.note ?? '') !== (incoming.note ?? '')) {
        diagnostics.push(diagnostic('warning', 'CEG_PRODUCER_CONCEPT_DIVERGENCE', `concepts.${name}`, `Concept "${name}" arrived with different authoring text.`));
        const label = [current.label, incoming.label].filter((item): item is string => item !== undefined).sort(compareText)[0];
        const note = [current.note, incoming.note].filter((item): item is string => item !== undefined).sort(compareText)[0];
        const next: CegSourceV1['concepts'][string] = {};
        if (label !== undefined) next.label = label;
        if (note !== undefined) next.note = note;
        concepts[name] = next;
      }
    }
    for (const alias of Object.keys(part.evidence ?? {}).sort(compareText)) {
      const selector = part.evidence?.[alias];
      if (!selector) continue;
      const current = evidence[alias];
      if (!current) {
        evidence[alias] = selector;
        continue;
      }
      if (canonicalize(current) !== canonicalize(selector)) {
        diagnostics.push(diagnostic('error', 'CEG_DUPLICATE_EVIDENCE', `evidence.${alias}`, `Evidence alias "${alias}" has two selectors.`));
      }
    }
    for (const relation of part.relations ?? []) {
      const key = `${relation.from}\0${relation.type}\0${relation.to}`;
      if (relationKeys.has(key)) continue;
      relationKeys.add(key);
      relations.push({ from: relation.from, type: relation.type, to: relation.to });
    }
    for (const binding of part.bindings ?? []) {
      const key = bindingKey(binding);
      if (bindingKeys.has(key)) continue;
      bindingKeys.add(key);
      bindings.push({
        concept: binding.concept,
        evidence: binding.evidence,
        requirements: [...binding.requirements],
        ...(binding.authority !== undefined ? { authority: binding.authority } : {}),
        ...(binding.unauthorized !== undefined ? { unauthorized: binding.unauthorized } : {}),
        ...(binding.validFrom !== undefined ? { validFrom: binding.validFrom } : {}),
        ...(binding.validUntil !== undefined ? { validUntil: binding.validUntil } : {}),
        ...(binding.provenance !== undefined ? { provenance: binding.provenance } : {}),
      });
    }
    for (const requirement of part.requirements ?? []) {
      if (!requirements.includes(requirement)) requirements.push(requirement);
    }
  }
  const source = canonicalCegSource({
    format: CEG_SOURCE_VERSION,
    concepts,
    evidence,
    relations,
    bindings,
    requirements,
  });
  return { source, diagnostics: sortDiagnostics(diagnostics) };
}

export function relationConflicts(relations: readonly CegRelationSource[]): CegDiagnostic[] {
  const byPair = new Map<string, { from: string; to: string; types: Set<string> }>();
  for (const relation of relations) {
    const key = JSON.stringify([relation.from, relation.to]);
    let entry = byPair.get(key);
    if (!entry) {
      entry = { from: relation.from, to: relation.to, types: new Set<string>() };
      byPair.set(key, entry);
    }
    entry.types.add(relation.type);
  }
  const diagnostics: CegDiagnostic[] = [];
  const entries = [...byPair.values()].sort(
    (left, right) => compareText(left.from, right.from) || compareText(left.to, right.to),
  );
  for (const { from, to, types } of entries) {
    const support = [...types].some((type) => SUPPORT.has(type));
    const opposition = [...types].some((type) => OPPOSITION.has(type));
    if (support && opposition) {
      diagnostics.push(diagnostic(
        'warning',
        'CEG_PRODUCER_RELATION_CONFLICT',
        'relations',
        `Both support and opposition relate ${from} to ${to}. Both are kept.`,
      ));
    }
  }
  return diagnostics;
}

export function acceptedFragment(proposals: readonly CegProposal[]): { source: CegSourceV1; diagnostics: CegDiagnostic[] } {
  const accepted = proposals.filter((proposal) => proposal.state === 'ACCEPTED');
  return mergeProducerFragments(accepted.map((proposal) => proposal.fragment));
}

export function applyProducerDecisions(runInput: unknown, decisionsInput: unknown): { ok: true; source: CegSourceV1; diagnostics: CegDiagnostic[] } | { ok: false; diagnostics: CegDiagnostic[] } {
  const run = interpretRun(runInput);
  if (!run) return { ok: false, diagnostics: [diagnostic('error', 'CEG_PRODUCER_OUTPUT_INVALID', '', 'Producer run must be ceg-producer-run-1.')] };
  const decisions = interpretDecisions(decisionsInput);
  if (!decisions.ok) return decisions;
  const byId = new Map(run.proposals.map((proposal) => [proposal.id, proposal]));
  const diagnostics: CegDiagnostic[] = [];
  const chosen: CegProposal[] = [];
  for (const decision of decisions.decisions) {
    const proposal = byId.get(decision.id);
    if (!proposal) {
      diagnostics.push(diagnostic('error', 'CEG_PRODUCER_OUTPUT_INVALID', `decisions.${decision.id}`, 'Decision names an unknown proposal.'));
      continue;
    }
    chosen.push({ ...proposal, state: decision.state });
  }
  if (diagnostics.some((item) => item.severity === 'error')) return { ok: false, diagnostics: sortDiagnostics(diagnostics) };
  const decided = new Set(decisions.decisions.map((decision) => decision.id));
  for (const proposal of run.proposals) {
    if (!decided.has(proposal.id) && proposal.state === 'ACCEPTED') chosen.push(proposal);
  }
  const merged = mergeProducerFragments(chosen.filter((proposal) => proposal.state === 'ACCEPTED').map((proposal) => proposal.fragment));
  return { ok: true, source: merged.source, diagnostics: sortDiagnostics([...merged.diagnostics, ...diagnostics]) };
}

export function explainCegProposal(runInput: unknown, proposalId: string): { ok: true; explanation: Record<string, unknown> } | { ok: false; diagnostics: CegDiagnostic[] } {
  if (typeof proposalId !== 'string' || proposalId.length === 0) {
    return { ok: false, diagnostics: [diagnostic('error', 'CEG_PRODUCER_OUTPUT_INVALID', 'proposalId', 'Proposal id must be a non-empty string.')] };
  }
  const run = interpretRun(runInput);
  if (!run) return { ok: false, diagnostics: [diagnostic('error', 'CEG_PRODUCER_OUTPUT_INVALID', '', 'Producer run must be ceg-producer-run-1.')] };
  const proposal = run.proposals.find((item) => item.id === proposalId);
  if (!proposal) return { ok: false, diagnostics: [diagnostic('error', 'CEG_PRODUCER_OUTPUT_INVALID', proposalId, 'Proposal was not found.')] };
  const observation = run.observations.find((item) => item.id === proposal.observationId);
  return {
    ok: true,
    explanation: {
      proposalId: proposal.id,
      state: proposal.state,
      producerId: proposal.producerId,
      producerVersion: proposal.producerVersion,
      domainPackId: run.provenance.domainPackId ?? null,
      domainPackRoot: run.provenance.domainPackRoot ?? null,
      ruleId: proposal.ruleId ?? null,
      evidenceId: proposal.evidenceId ?? null,
      span: observation?.span ?? null,
      excerpt: observation?.excerpt ?? null,
      textDigest: observation?.textDigest ?? null,
      confidence: proposal.confidence ?? null,
      fragment: canonicalFragment(proposal.fragment),
      aliases: run.aliases ?? [],
    },
  };
}

export function renderProducerReview(runInput: unknown): string {
  const run = interpretRun(runInput);
  if (!run) return 'CEG PRODUCER REVIEW\ninvalid producer run';
  const lines = [
    'CEG PRODUCER REVIEW',
    `producer   ${run.producer.id} ${run.producer.version}`,
    `domain     ${run.provenance.domainPackId ?? '(none)'} ${run.provenance.domainPackRoot ?? ''}`,
    `proposals  ${run.proposals.length}`,
  ];
  for (const proposal of run.proposals) {
    const observation = run.observations.find((item) => item.id === proposal.observationId);
    const relation = proposal.fragment.relations?.[0];
    lines.push('');
    lines.push('PROPOSAL');
    lines.push(proposal.id);
    lines.push(`state      ${proposal.state}`);
    if (relation) lines.push(`relation   ${relation.from} ${relation.type} ${relation.to}`);
    const concepts = Object.keys(proposal.fragment.concepts ?? {});
    if (concepts.length > 0) lines.push(`concepts   ${concepts.join(', ')}`);
    if (proposal.evidenceId) lines.push(`evidence   ${proposal.evidenceId}`);
    if (observation?.excerpt) lines.push(`text       ${observation.excerpt}`);
    lines.push(`producer   ${proposal.producerId}`);
    if (proposal.policyClass) lines.push(`policy     ${proposal.policyClass}`);
    lines.push(`reason     ${proposal.reason ?? observation?.reason ?? proposal.ruleId ?? '(none)'}`);
    if (proposal.confidence !== undefined) lines.push(`confidence ${proposal.confidence}`);
    lines.push('decision   ACCEPTED or REJECTED in a ceg-decisions-1 file');
  }
  const covered = new Set(run.proposals.map((proposal) => proposal.observationId));
  for (const observation of run.observations) {
    if (covered.has(observation.id)) continue;
    lines.push('');
    lines.push('OBSERVATION');
    lines.push(observation.id);
    lines.push(`evidence   ${observation.evidenceId}`);
    if (observation.policyClass) lines.push(`policy     ${observation.policyClass}`);
    lines.push(`reason     ${observation.reason ?? observation.ruleId ?? '(none)'}`);
    if (observation.excerpt) lines.push(`text       ${observation.excerpt}`);
  }
  if (run.aliases && run.aliases.length > 0) {
    lines.push('');
    lines.push('ALIAS PROPOSALS');
    for (const alias of run.aliases) lines.push(`${alias.phrase} -> ${alias.concept}`);
  }
  return lines.join('\n');
}

export function canonicalRun(run: CegProducerRun): CegProducerRun {
  const parsed = JSON.parse(canonicalize(run)) as CegProducerRun;
  return parsed;
}

export function interpretRun(value: unknown): CegProducerRun | null {
  if (!isRecord(value)) return null;
  const format = ownProp(value, 'format');
  const rawProducer = ownProp(value, 'producer');
  const rawFragment = ownProp(value, 'fragment');
  const rawDiagnostics = ownProp(value, 'diagnostics');
  const rawObservations = ownProp(value, 'observations');
  const rawProposals = ownProp(value, 'proposals');
  const rawAliases = ownProp(value, 'aliases');
  const rawProvenance = ownProp(value, 'provenance');
  if (format !== CEG_PRODUCER_RUN_FORMAT) return null;
  if (!isRecord(rawProducer)) return null;
  const producerId = ownProp(rawProducer, 'id');
  const producerVersion = ownProp(rawProducer, 'version');
  if (typeof producerId !== 'string' || typeof producerVersion !== 'string') return null;
  if (
    !isRecord(rawFragment) ||
    !Array.isArray(rawDiagnostics) ||
    !Array.isArray(rawObservations) ||
    !Array.isArray(rawProposals) ||
    !isRecord(rawProvenance)
  ) {
    return null;
  }
  const snappedProposals: CegProposal[] = [];
  const proposalCount = rawProposals.length;
  for (let i = 0; i < proposalCount; i++) {
    if (!hasOwn(rawProposals, i)) return null;
    const rawProposal = rawProposals[i];
    if (rawProposals.length !== proposalCount) return null;
    const snapped = snapshotVerifiedProposal(rawProposal);
    if (!snapped) return null;
    snappedProposals.push(snapped);
  }
  const snappedFragment = snapshotPlainValue(rawFragment);
  const snappedDiagnostics = snapshotDenseArray(rawDiagnostics);
  const snappedObservations = snapshotDenseArray(rawObservations);
  const snappedProvenance = snapshotPlainValue(rawProvenance);
  if (
    snappedFragment === SNAPSHOT_INVALID ||
    !isRecord(snappedFragment) ||
    !snappedDiagnostics ||
    !snappedObservations ||
    snappedProvenance === SNAPSHOT_INVALID ||
    !isRecord(snappedProvenance)
  ) {
    return null;
  }
  let snappedAliases: CegAliasProposal[] | undefined;
  if (rawAliases !== undefined) {
    if (!Array.isArray(rawAliases)) return null;
    const aliases = snapshotDenseArray(rawAliases);
    if (!aliases) return null;
    snappedAliases = aliases as CegAliasProposal[];
  }
  return {
    format: CEG_PRODUCER_RUN_FORMAT,
    producer: { id: producerId, version: producerVersion },
    fragment: snappedFragment as CegSourceV1,
    diagnostics: snappedDiagnostics as CegDiagnostic[],
    observations: snappedObservations as CegObservation[],
    proposals: snappedProposals,
    ...(snappedAliases === undefined ? {} : { aliases: snappedAliases }),
    provenance: snappedProvenance as CegProducerProvenance,
  };
}

function snapshotVerifiedProposal(value: unknown): CegProposal | null {
  if (!isRecord(value)) return null;
  const id = ownProp(value, 'id');
  const state = ownProp(value, 'state');
  const producerId = ownProp(value, 'producerId');
  const producerVersion = ownProp(value, 'producerVersion');
  const rawFragment = ownProp(value, 'fragment');
  const ruleId = optionalText(ownProp(value, 'ruleId'));
  const evidenceId = optionalText(ownProp(value, 'evidenceId'));
  const observationId = optionalText(ownProp(value, 'observationId'));
  const confidence = ownProp(value, 'confidence');
  const policyClass = ownProp(value, 'policyClass');
  const reason = ownProp(value, 'reason');
  if (
    typeof id !== 'string' ||
    typeof producerId !== 'string' ||
    typeof producerVersion !== 'string' ||
    !isRecord(rawFragment) ||
    ruleId === false ||
    evidenceId === false ||
    observationId === false
  ) {
    return null;
  }
  const snappedFrag = snapshotPlainValue(rawFragment);
  if (snappedFrag === SNAPSHOT_INVALID || !isRecord(snappedFrag)) return null;
  const fragment = snappedFrag as CegSourceFragment;
  try {
    const expected = proposalId({
      producerId,
      producerVersion,
      ruleId,
      evidenceId,
      observationId,
      fragment,
    });
    if (id !== expected) return null;
  } catch {
    return null;
  }
  const snapped: CegProposal = {
    id,
    state: state as ProposalState,
    producerId,
    producerVersion,
    fragment,
  };
  if (ruleId !== undefined) snapped.ruleId = ruleId;
  if (evidenceId !== undefined) snapped.evidenceId = evidenceId;
  if (observationId !== undefined) snapped.observationId = observationId;
  if (confidence !== undefined) snapped.confidence = confidence as number;
  if (policyClass !== undefined) snapped.policyClass = policyClass as CegProposal['policyClass'];
  if (reason !== undefined) snapped.reason = reason as string;
  return snapped;
}

function optionalText(value: unknown): string | undefined | false {
  if (value === undefined) return undefined;
  return typeof value === 'string' ? value : false;
}

export function packProvenance(pack: DomainPackV1 | undefined, root: string | undefined): Pick<CegProducerProvenance, 'domainPackId' | 'domainPackVersion' | 'domainPackRoot'> {
  if (!pack || !root) return {};
  return { domainPackId: pack.id, domainPackVersion: pack.version, domainPackRoot: root };
}

function interpretDecisions(value: unknown): { ok: true; decisions: Array<{ id: string; state: ProposalState }> } | { ok: false; diagnostics: CegDiagnostic[] } {
  if (!isRecord(value)) {
    return { ok: false, diagnostics: [diagnostic('error', 'CEG_PRODUCER_OUTPUT_INVALID', 'decisions', 'Decisions must be ceg-decisions-1.')] };
  }
  const format = ownProp(value, 'format');
  const rawDecisions = ownProp(value, 'decisions');
  if (format !== CEG_DECISIONS_FORMAT || !Array.isArray(rawDecisions)) {
    return { ok: false, diagnostics: [diagnostic('error', 'CEG_PRODUCER_OUTPUT_INVALID', 'decisions', 'Decisions must be ceg-decisions-1.')] };
  }
  const decisions: Array<{ id: string; state: ProposalState }> = [];
  const seen = new Set<string>();
  const diagnostics: CegDiagnostic[] = [];
  const count = rawDecisions.length;
  for (let index = 0; index < count; index++) {
    if (!hasOwn(rawDecisions, index)) {
      diagnostics.push(diagnostic('error', 'CEG_PRODUCER_OUTPUT_INVALID', `decisions[${index}]`, 'A decision needs a proposal id and a state.'));
      continue;
    }
    const item = rawDecisions[index];
    if (rawDecisions.length !== count) {
      return { ok: false, diagnostics: [diagnostic('error', 'CEG_PRODUCER_OUTPUT_INVALID', 'decisions', 'Decisions must be ceg-decisions-1.')] };
    }
    if (!isRecord(item)) {
      diagnostics.push(diagnostic('error', 'CEG_PRODUCER_OUTPUT_INVALID', `decisions[${index}]`, 'A decision needs a proposal id and a state.'));
      continue;
    }
    const itemId = ownProp(item, 'id');
    const itemState = ownProp(item, 'state');
    if (typeof itemId !== 'string' || typeof itemState !== 'string' || !INTERNAL_PROPOSAL_STATES.has(itemState)) {
      diagnostics.push(diagnostic('error', 'CEG_PRODUCER_OUTPUT_INVALID', `decisions[${index}]`, 'A decision needs a proposal id and a state.'));
      continue;
    }
    if (seen.has(itemId)) {
      diagnostics.push(diagnostic('error', 'CEG_PRODUCER_OUTPUT_INVALID', `decisions.${itemId}`, 'Duplicate decision.'));
      continue;
    }
    seen.add(itemId);
    decisions.push({ id: itemId, state: itemState as ProposalState });
  }
  if (diagnostics.length > 0) return { ok: false, diagnostics };
  return { ok: true, decisions };
}

function canonicalFragment(fragment: CegSourceFragment): CegSourceV1 {
  return canonicalCegSource({
    format: CEG_SOURCE_VERSION,
    concepts: fragment.concepts ?? {},
    evidence: fragment.evidence ?? {},
    relations: fragment.relations ?? [],
    bindings: fragment.bindings ?? [],
    requirements: fragment.requirements ?? [],
  });
}

function bindingKey(binding: CegBindingSource): string {
  return [
    binding.concept,
    binding.evidence,
    [...binding.requirements].sort(compareText).join('\0'),
    binding.authority ?? '',
    binding.unauthorized === true ? '1' : '0',
    binding.validFrom ?? '',
    binding.validUntil ?? '',
    binding.provenance ?? '',
  ].join('\u001f');
}

function hasOwn(value: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function ownProp(record: Record<string, unknown>, key: string): unknown {
  return hasOwn(record, key) ? record[key] : undefined;
}

function snapshotDenseArray(items: readonly unknown[], seen = new WeakSet<object>()): unknown[] | undefined {
  if (seen.has(items)) return undefined;
  seen.add(items);
  try {
    const len = items.length;
    const out: unknown[] = new Array(len);
    for (let i = 0; i < len; i++) {
      if (!hasOwn(items, i)) return undefined;
      const entry = items[i];
      if (items.length !== len) return undefined;
      const snapped = snapshotPlainValue(entry, seen);
      if (snapped === SNAPSHOT_INVALID) return undefined;
      out[i] = snapped;
    }
    return out;
  } finally {
    seen.delete(items);
  }
}

const SNAPSHOT_INVALID = Symbol('snapshot-invalid');

function snapshotPlainValue(value: unknown, seen = new WeakSet<object>()): unknown {
  if (value === null || value === undefined) return value;
  const kind = typeof value;
  if (kind === 'string' || kind === 'boolean' || kind === 'number') return value;
  if (kind !== 'object') return SNAPSHOT_INVALID;
  if (Array.isArray(value)) {
    const arr = snapshotDenseArray(value, seen);
    return arr === undefined ? SNAPSHOT_INVALID : arr;
  }
  if (!isRecord(value)) return SNAPSHOT_INVALID;
  if (seen.has(value)) return SNAPSHOT_INVALID;
  seen.add(value);
  try {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>)) {
      const child = snapshotPlainValue((value as Record<string, unknown>)[key], seen);
      if (child === SNAPSHOT_INVALID) return SNAPSHOT_INVALID;
      Object.defineProperty(out, key, {
        value: child,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return out;
  } finally {
    seen.delete(value);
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

function isRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

export function selectorObject(selector: CegEvidenceSelector): CegEvidenceSelector {
  return selector;
}
