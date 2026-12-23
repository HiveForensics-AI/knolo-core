import { canonicalize } from '../canonicalize.js';
import { CEG_SOURCE_VERSION } from './constants.js';
import { diagnostic, hasErrors, isReservedObjectKey, sortDiagnostics, type CegDiagnostic } from './diagnostics.js';
import {
  canonicalCegSource,
  compareText,
  type CegBindingSource,
  type CegConcept,
  type CegEvidenceSelector,
  type CegRelationSource,
  type CegSourceFragment,
  type CegSourceV1,
} from './model.js';

type Draft = {
  concepts: { name: string; concept: CegConcept }[];
  evidence: { alias: string; selector: CegEvidenceSelector }[];
  relations: CegRelationSource[];
  bindings: CegBindingSource[];
  requirements: string[];
};

function cloneSelector(selector: CegEvidenceSelector): CegEvidenceSelector {
  if (selector && typeof selector === 'object' && 'meta' in selector && selector.meta && typeof selector.meta === 'object') {
    const meta: Record<string, string> = {};
    for (const key of Object.keys(selector.meta)) {
      Object.defineProperty(meta, key, {
        value: selector.meta[key],
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return { meta };
  }
  return { ...selector };
}

/** Immutable authoring builder. Method order does not affect canonical output. */
export class CegSourceBuilder {
  private constructor(private readonly draft: Draft) {}

  static empty(): CegSourceBuilder {
    return new CegSourceBuilder({ concepts: [], evidence: [], relations: [], bindings: [], requirements: [] });
  }

  concept(name: string, fields: CegConcept = {}): CegSourceBuilder {
    const concept: CegConcept = {};
    if (fields.label !== undefined) concept.label = fields.label;
    if (fields.note !== undefined) concept.note = fields.note;
    return new CegSourceBuilder({ ...this.draft, concepts: [...this.draft.concepts, { name, concept }] });
  }

  evidence(alias: string, selector: CegEvidenceSelector): CegSourceBuilder {
    return new CegSourceBuilder({
      ...this.draft,
      evidence: [...this.draft.evidence, { alias, selector: cloneSelector(selector) }],
    });
  }

  relation(from: string, type: string, to: string): CegSourceBuilder {
    return new CegSourceBuilder({ ...this.draft, relations: [...this.draft.relations, { from, type, to }] });
  }

  bind(concept: string, binding: {
    evidence: string;
    evidenceId?: string;
    requirements?: string[];
    authority?: number;
    unauthorized?: boolean;
    validFrom?: string;
    validUntil?: string;
    provenance?: string;
  }): CegSourceBuilder {
    const next: CegBindingSource = {
      concept,
      evidence: binding.evidence,
      requirements: [...(binding.requirements ?? [])],
    };
    if (binding.authority !== undefined) next.authority = binding.authority;
    if (binding.unauthorized === true) next.unauthorized = true;
    if (binding.validFrom !== undefined) next.validFrom = binding.validFrom;
    if (binding.validUntil !== undefined) next.validUntil = binding.validUntil;
    if (binding.provenance !== undefined) next.provenance = binding.provenance;
    return new CegSourceBuilder({ ...this.draft, bindings: [...this.draft.bindings, next] });
  }

  requirement(name: string): CegSourceBuilder {
    return new CegSourceBuilder({ ...this.draft, requirements: [...this.draft.requirements, name] });
  }

  buildFrom(base: CegSourceV1): { source: CegSourceV1; diagnostics: CegDiagnostic[] } {
    const built = this.build();
    const diagnostics = [...built.diagnostics];
    const concepts = { ...base.concepts };
    for (const [name, concept] of Object.entries(built.source.concepts)) {
      if (Object.prototype.hasOwnProperty.call(concepts, name)) {
        diagnostics.push(diagnostic('error', 'CEG_DUPLICATE_CONCEPT', `concepts.${name}`, `Duplicate concept "${name}".`));
        continue;
      }
      concepts[name] = concept;
    }
    const evidence = { ...base.evidence };
    for (const [alias, selector] of Object.entries(built.source.evidence)) {
      if (Object.prototype.hasOwnProperty.call(evidence, alias)) {
        diagnostics.push(diagnostic('error', 'CEG_DUPLICATE_EVIDENCE', `evidence.${alias}`, `Duplicate evidence alias "${alias}".`));
        continue;
      }
      evidence[alias] = selector;
    }
    if (hasErrors(diagnostics)) return { source: base, diagnostics: sortDiagnostics(diagnostics) };
    return {
      source: canonicalCegSource({
        format: CEG_SOURCE_VERSION,
        concepts,
        evidence,
        relations: [...base.relations, ...built.source.relations],
        bindings: [...base.bindings, ...built.source.bindings],
        requirements: [...base.requirements, ...built.source.requirements],
      }),
      diagnostics: [],
    };
  }

  build(): { source: CegSourceV1; diagnostics: CegDiagnostic[] } {
    const diagnostics: CegDiagnostic[] = [];
    const concepts: CegSourceV1['concepts'] = {};
    for (const entry of this.draft.concepts) {
      if (isReservedObjectKey(entry.name)) {
        diagnostics.push(
          diagnostic('error', 'CEG_INVALID_IDENTIFIER', `concepts.${entry.name}`, `Reserved concept identifier "${entry.name}".`),
        );
        continue;
      }
      if (Object.prototype.hasOwnProperty.call(concepts, entry.name)) {
        diagnostics.push(diagnostic('error', 'CEG_DUPLICATE_CONCEPT', `concepts.${entry.name}`, `Duplicate concept "${entry.name}".`));
        continue;
      }
      concepts[entry.name] = entry.concept;
    }
    const evidence: CegSourceV1['evidence'] = {};
    for (const entry of this.draft.evidence) {
      if (isReservedObjectKey(entry.alias)) {
        diagnostics.push(
          diagnostic('error', 'CEG_INVALID_IDENTIFIER', `evidence.${entry.alias}`, `Reserved evidence alias "${entry.alias}".`),
        );
        continue;
      }
      if (Object.prototype.hasOwnProperty.call(evidence, entry.alias)) {
        diagnostics.push(diagnostic('error', 'CEG_DUPLICATE_EVIDENCE', `evidence.${entry.alias}`, `Duplicate evidence alias "${entry.alias}".`));
        continue;
      }
      evidence[entry.alias] = entry.selector;
    }
    const source = canonicalCegSource({
      format: CEG_SOURCE_VERSION,
      concepts,
      evidence,
      relations: this.draft.relations,
      bindings: this.draft.bindings,
      requirements: this.draft.requirements,
    });
    return { source, diagnostics: sortDiagnostics(diagnostics) };
  }
}

export function createCegSource(): CegSourceBuilder {
  return CegSourceBuilder.empty();
}

export function addCegConcept(source: CegSourceV1, name: string, fields: CegConcept = {}): { source: CegSourceV1; diagnostics: CegDiagnostic[] } {
  return createCegSource().concept(name, fields).buildFrom(source);
}

export function addCegEvidence(source: CegSourceV1, alias: string, selector: CegEvidenceSelector): { source: CegSourceV1; diagnostics: CegDiagnostic[] } {
  if (isReservedObjectKey(alias)) {
    return {
      source,
      diagnostics: [diagnostic('error', 'CEG_INVALID_IDENTIFIER', `evidence.${alias}`, `Reserved evidence alias "${alias}".`)],
    };
  }
  if (Object.prototype.hasOwnProperty.call(source.evidence, alias)) {
    return {
      source,
      diagnostics: [diagnostic('error', 'CEG_DUPLICATE_EVIDENCE', `evidence.${alias}`, `Duplicate evidence alias "${alias}".`)],
    };
  }
  return {
    source: canonicalCegSource({ ...source, evidence: { ...source.evidence, [alias]: cloneSelector(selector) } }),
    diagnostics: [],
  };
}

export function addCegRelation(source: CegSourceV1, from: string, type: string, to: string): { source: CegSourceV1; diagnostics: CegDiagnostic[] } {
  return {
    source: canonicalCegSource({ ...source, relations: [...source.relations, { from, type, to }] }),
    diagnostics: [],
  };
}

export function addCegBinding(source: CegSourceV1, binding: CegBindingSource): { source: CegSourceV1; diagnostics: CegDiagnostic[] } {
  return {
    source: canonicalCegSource({ ...source, bindings: [...source.bindings, binding] }),
    diagnostics: [],
  };
}

type OwnReadResult =
  | { ok: true; present: false; value: undefined }
  | { ok: true; present: true; value: unknown }
  | { ok: false };

const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (WEAK_REF_DEREF) {
      try {
        WEAK_REF_DEREF.call(value);
        return false;
      } catch {
        // not WeakRef
      }
    }
    if (FINALIZATION_REGISTRY_UNREGISTER) {
      try {
        FINALIZATION_REGISTRY_UNREGISTER.call(value, {});
        return false;
      } catch {
        // not FinalizationRegistry
      }
    }
    return true;
  } catch {
    return false;
  }
}

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function readOwnProperty(target: object, key: PropertyKey): OwnReadResult {
  let desc: PropertyDescriptor | undefined;
  try {
    desc = Object.getOwnPropertyDescriptor(target, key);
  } catch {
    return { ok: false };
  }
  if (!desc) return { ok: true, present: false, value: undefined };
  if (Object.prototype.hasOwnProperty.call(desc, 'value')) {
    return { ok: true, present: true, value: desc.value };
  }
  if (typeof desc.get === 'function') {
    try {
      return { ok: true, present: true, value: Reflect.apply(desc.get, target, []) };
    } catch {
      return { ok: false };
    }
  }
  return { ok: true, present: true, value: undefined };
}

function readArrayLength(array: unknown[]): number | null {
  const lenRead = readOwnProperty(array, 'length');
  if (!lenRead.ok || !lenRead.present) return null;
  const len = lenRead.value;
  if (typeof len !== 'number' || !Number.isSafeInteger(len) || Object.is(len, -0) || len < 0 || len > 1_000_000) {
    return null;
  }
  return len;
}

function snapshotArrayField(value: unknown, path: string, diagnostics: CegDiagnostic[]): unknown[] | null {
  if (value === undefined || value === null) return [];
  if (!isArraySafe(value)) {
    diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', path, `${path} must be an array.`));
    return null;
  }
  const len = readArrayLength(value);
  if (len === null) {
    diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', path, `${path} has an invalid length.`));
    return null;
  }
  const items: unknown[] = [];
  for (let index = 0; index < len; index += 1) {
    const itemRead = readOwnProperty(value, String(index));
    if (!itemRead.ok || !itemRead.present) {
      diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', `${path}[${index}]`, `${path}[${index}] could not be read.`));
      return null;
    }
    items.push(itemRead.value);
  }
  return items;
}

function snapshotConcept(value: unknown, path: string, diagnostics: CegDiagnostic[]): CegConcept | null {
  if (value === undefined || value === null) return null;
  if (!isPlainRecord(value)) {
    diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', path, 'A concept must be a plain object.'));
    return null;
  }
  const labelRead = readOwnProperty(value, 'label');
  const noteRead = readOwnProperty(value, 'note');
  if (!labelRead.ok || !noteRead.ok) {
    diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', path, 'Concept fields could not be read.'));
    return null;
  }
  const concept: CegConcept = {};
  if (labelRead.present && labelRead.value !== undefined) concept.label = labelRead.value as string;
  if (noteRead.present && noteRead.value !== undefined) concept.note = noteRead.value as string;
  return concept;
}

function snapshotSelector(value: unknown, path: string, diagnostics: CegDiagnostic[]): CegEvidenceSelector | null {
  if (value === undefined || value === null) return null;
  if (!isPlainRecord(value)) {
    diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', path, 'An evidence selector must be a plain object.'));
    return null;
  }
  const metaRead = readOwnProperty(value, 'meta');
  const objectIdRead = readOwnProperty(value, 'objectId');
  const locatorRead = readOwnProperty(value, 'locator');
  const sourceRead = readOwnProperty(value, 'source');
  const namespaceRead = readOwnProperty(value, 'namespace');
  if (!metaRead.ok || !objectIdRead.ok || !locatorRead.ok || !sourceRead.ok || !namespaceRead.ok) {
    diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', path, 'Evidence selector fields could not be read.'));
    return null;
  }
  if (metaRead.present && metaRead.value !== undefined) {
    if (!isPlainRecord(metaRead.value)) {
      diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', `${path}.meta`, 'Evidence selector meta must be a plain object.'));
      return null;
    }
    let metaKeys: string[];
    try {
      metaKeys = Object.keys(metaRead.value).sort(compareText);
    } catch {
      diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', `${path}.meta`, 'Evidence selector meta keys could not be inspected.'));
      return null;
    }
    const meta: Record<string, string> = {};
    for (const key of metaKeys) {
      const valRead = readOwnProperty(metaRead.value, key);
      if (!valRead.ok) {
        diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', `${path}.meta.${key}`, 'Evidence selector meta value could not be read.'));
        return null;
      }
      Object.defineProperty(meta, key, {
        value: valRead.value,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return { meta };
  }
  if (objectIdRead.present && objectIdRead.value !== undefined) {
    return { objectId: objectIdRead.value as string };
  }
  if (locatorRead.present && locatorRead.value !== undefined) {
    return { locator: locatorRead.value as string };
  }
  if (sourceRead.present && sourceRead.value !== undefined) {
    return namespaceRead.present && namespaceRead.value !== undefined
      ? { source: sourceRead.value as string, namespace: namespaceRead.value as string }
      : { source: sourceRead.value as string };
  }
  return {} as CegEvidenceSelector;
}

function snapshotRelation(value: unknown, path: string, diagnostics: CegDiagnostic[]): CegRelationSource | null {
  if (!isPlainRecord(value)) {
    diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', path, 'A relation must be a plain object.'));
    return null;
  }
  const fromRead = readOwnProperty(value, 'from');
  const typeRead = readOwnProperty(value, 'type');
  const toRead = readOwnProperty(value, 'to');
  if (
    !fromRead.ok ||
    !typeRead.ok ||
    !toRead.ok ||
    typeof fromRead.value !== 'string' ||
    typeof typeRead.value !== 'string' ||
    typeof toRead.value !== 'string'
  ) {
    diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', path, 'Relation fields must be readable strings.'));
    return null;
  }
  return {
    from: fromRead.value,
    type: typeRead.value,
    to: toRead.value,
  };
}

function snapshotBinding(value: unknown, path: string, diagnostics: CegDiagnostic[]): CegBindingSource | null {
  if (!isPlainRecord(value)) {
    diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', path, 'A binding must be a plain object.'));
    return null;
  }
  const conceptRead = readOwnProperty(value, 'concept');
  const evidenceRead = readOwnProperty(value, 'evidence');
  const reqsRead = readOwnProperty(value, 'requirements');
  const authorityRead = readOwnProperty(value, 'authority');
  const unauthorizedRead = readOwnProperty(value, 'unauthorized');
  const validFromRead = readOwnProperty(value, 'validFrom');
  const validUntilRead = readOwnProperty(value, 'validUntil');
  const provenanceRead = readOwnProperty(value, 'provenance');
  if (
    !conceptRead.ok ||
    !evidenceRead.ok ||
    !reqsRead.ok ||
    !authorityRead.ok ||
    !unauthorizedRead.ok ||
    !validFromRead.ok ||
    !validUntilRead.ok ||
    !provenanceRead.ok
  ) {
    diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', path, 'Binding fields could not be read.'));
    return null;
  }
  if (typeof conceptRead.value !== 'string' || typeof evidenceRead.value !== 'string') {
    diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', path, 'Binding concept and evidence must be strings.'));
    return null;
  }
  const rawReqs = snapshotArrayField(reqsRead.value, `${path}.requirements`, diagnostics);
  if (!rawReqs) return null;
  for (let index = 0; index < rawReqs.length; index += 1) {
    if (typeof rawReqs[index] !== 'string') {
      diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', `${path}.requirements[${index}]`, 'Requirement must be a string.'));
      return null;
    }
  }
  const binding: CegBindingSource = {
    concept: conceptRead.value,
    evidence: evidenceRead.value,
    requirements: rawReqs as string[],
  };
  if (authorityRead.present && authorityRead.value !== undefined) binding.authority = authorityRead.value as number;
  if (unauthorizedRead.present && unauthorizedRead.value === true) binding.unauthorized = true;
  if (validFromRead.present && validFromRead.value !== undefined) binding.validFrom = validFromRead.value as string;
  if (validUntilRead.present && validUntilRead.value !== undefined) binding.validUntil = validUntilRead.value as string;
  if (provenanceRead.present && provenanceRead.value !== undefined) binding.provenance = provenanceRead.value as string;
  return binding;
}

function snapshotNamedEntries<T>(
  rawMap: unknown,
  section: 'concepts' | 'evidence',
  duplicateCode: 'CEG_DUPLICATE_CONCEPT' | 'CEG_DUPLICATE_EVIDENCE',
  entryNoun: string,
  target: Record<string, T>,
  snapshotEntry: (value: unknown, path: string, diagnostics: CegDiagnostic[]) => T | null,
  diagnostics: CegDiagnostic[],
): void {
  if (rawMap === undefined || rawMap === null) return;
  if (!isPlainRecord(rawMap)) {
    diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', section, `CEG source ${section} must be an object.`));
    return;
  }
  let keys: string[];
  try {
    keys = Object.keys(rawMap).sort(compareText);
  } catch {
    diagnostics.push(
      diagnostic('error', 'CEG_SOURCE_INVALID', section, `CEG source ${section} keys could not be inspected.`),
    );
    return;
  }
  for (const key of keys) {
    const path = `${section}.${key}`;
    if (isReservedObjectKey(key)) {
      diagnostics.push(diagnostic('error', 'CEG_INVALID_IDENTIFIER', path, `Reserved ${entryNoun} "${key}".`));
      continue;
    }
    if (Object.prototype.hasOwnProperty.call(target, key)) {
      diagnostics.push(diagnostic('error', duplicateCode, path, `Duplicate ${entryNoun} "${key}".`));
      continue;
    }
    const entryRead = readOwnProperty(rawMap, key);
    if (!entryRead.ok) {
      diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', path, `CEG source ${entryNoun} could not be read.`));
      continue;
    }
    const entry = snapshotEntry(entryRead.value, path, diagnostics);
    if (entry) target[key] = entry;
  }
}

export function mergeCegSources(parts: Array<CegSourceV1 | CegSourceFragment>): { source: CegSourceV1; diagnostics: CegDiagnostic[] } {
  const concepts: CegSourceV1['concepts'] = {};
  const evidence: CegSourceV1['evidence'] = {};
  const relations: CegRelationSource[] = [];
  const bindings: CegBindingSource[] = [];
  const requirements: string[] = [];
  const emptySource = (): CegSourceV1 => ({
    format: CEG_SOURCE_VERSION,
    concepts,
    evidence,
    relations,
    bindings,
    requirements,
  });
  const diagnostics: CegDiagnostic[] = [];
  if (!isArraySafe(parts)) {
    return {
      source: canonicalCegSource(emptySource()),
      diagnostics: [diagnostic('error', 'CEG_SOURCE_INVALID', 'parts', 'CEG source parts must be an array.')],
    };
  }
  const partCount = readArrayLength(parts);
  if (partCount === null) {
    return {
      source: canonicalCegSource(emptySource()),
      diagnostics: [diagnostic('error', 'CEG_SOURCE_INVALID', 'parts', 'CEG source parts must be an array.')],
    };
  }
  for (let partIndex = 0; partIndex < partCount; partIndex += 1) {
    const partRead = readOwnProperty(parts, String(partIndex));
    if (!partRead.ok || !partRead.present || !isPlainRecord(partRead.value)) {
      diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', 'parts', 'Each CEG source part must be an object.'));
      continue;
    }
    const part = partRead.value;
    const rawConceptsRead = readOwnProperty(part, 'concepts');
    const rawEvidenceRead = readOwnProperty(part, 'evidence');
    const rawRelationsRead = readOwnProperty(part, 'relations');
    const rawBindingsRead = readOwnProperty(part, 'bindings');
    const rawRequirementsRead = readOwnProperty(part, 'requirements');
    if (!rawConceptsRead.ok || !rawEvidenceRead.ok || !rawRelationsRead.ok || !rawBindingsRead.ok || !rawRequirementsRead.ok) {
      diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', 'parts', 'CEG source part fields could not be read.'));
      continue;
    }

    snapshotNamedEntries(
      rawConceptsRead.value,
      'concepts',
      'CEG_DUPLICATE_CONCEPT',
      'concept identifier',
      concepts,
      snapshotConcept,
      diagnostics,
    );
    snapshotNamedEntries(
      rawEvidenceRead.value,
      'evidence',
      'CEG_DUPLICATE_EVIDENCE',
      'evidence alias',
      evidence,
      snapshotSelector,
      diagnostics,
    );

    const rawRelations = snapshotArrayField(rawRelationsRead.value, 'relations', diagnostics);
    if (rawRelations) {
      for (let index = 0; index < rawRelations.length; index += 1) {
        const relation = snapshotRelation(rawRelations[index], `relations[${index}]`, diagnostics);
        if (relation) relations.push(relation);
      }
    }

    const rawBindings = snapshotArrayField(rawBindingsRead.value, 'bindings', diagnostics);
    if (rawBindings) {
      for (let index = 0; index < rawBindings.length; index += 1) {
        const binding = snapshotBinding(rawBindings[index], `bindings[${index}]`, diagnostics);
        if (binding) bindings.push(binding);
      }
    }

    const rawRequirements = snapshotArrayField(rawRequirementsRead.value, 'requirements', diagnostics);
    if (rawRequirements) {
      for (let index = 0; index < rawRequirements.length; index += 1) {
        const req = rawRequirements[index];
        if (typeof req !== 'string') {
          diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', `requirements[${index}]`, 'Requirement must be a string.'));
          continue;
        }
        requirements.push(req);
      }
    }
  }
  const source = emptySource();
  if (hasErrors(diagnostics)) {
    return { source: canonicalCegSource(source), diagnostics: sortDiagnostics(diagnostics) };
  }
  return { source: canonicalCegSource(source), diagnostics: [] };
}

export function emitCegSourceJson(source: CegSourceV1): string {
  return `${canonicalize(canonicalCegSource(source))}\n`;
}

export function emitCegSourceYaml(source: CegSourceV1): string {
  const canonical = canonicalCegSource(source);
  const lines = [`format: ${CEG_SOURCE_VERSION}`];
  const conceptNames = Object.keys(canonical.concepts);
  if (conceptNames.length > 0) lines.push('concepts:');
  for (const name of conceptNames) {
    const concept = canonical.concepts[name] ?? {};
    lines.push(`  ${yamlKey(name)}:`);
    if (concept.label !== undefined) lines.push(`    label: ${yamlScalar(concept.label)}`);
    if (concept.note !== undefined) lines.push(`    note: ${yamlScalar(concept.note)}`);
  }
  const aliases = Object.keys(canonical.evidence);
  if (aliases.length > 0) lines.push('evidence:');
  for (const alias of aliases) {
    const selector = canonical.evidence[alias];
    lines.push(`  ${yamlKey(alias)}:`);
    if (!selector) continue;
    if ('objectId' in selector) lines.push(`    objectId: ${yamlScalar(selector.objectId)}`);
    if ('source' in selector) {
      lines.push(`    source: ${yamlScalar(selector.source)}`);
      if (selector.namespace !== undefined) lines.push(`    namespace: ${yamlScalar(selector.namespace)}`);
    }
    if ('locator' in selector) lines.push(`    locator: ${yamlScalar(selector.locator)}`);
    if ('meta' in selector) {
      lines.push('    meta:');
      for (const key of Object.keys(selector.meta).sort(compareText)) {
        lines.push(`      ${yamlKey(key)}: ${yamlScalar(selector.meta[key] ?? '')}`);
      }
    }
  }
  if (canonical.relations.length > 0) lines.push('relations:');
  for (const relation of canonical.relations) {
    lines.push(`  - from: ${yamlScalar(relation.from)}`);
    lines.push(`    type: ${yamlScalar(relation.type)}`);
    lines.push(`    to: ${yamlScalar(relation.to)}`);
  }
  if (canonical.bindings.length > 0) lines.push('bindings:');
  for (const binding of canonical.bindings) {
    lines.push(`  - concept: ${yamlScalar(binding.concept)}`);
    lines.push(`    evidence: ${yamlScalar(binding.evidence)}`);
    if (binding.requirements.length > 0) lines.push('    requirements:');
    for (const requirement of binding.requirements) lines.push(`      - ${yamlScalar(requirement)}`);
    if (binding.authority !== undefined) lines.push(`    authority: ${binding.authority}`);
    if (binding.unauthorized === true) lines.push('    unauthorized: true');
    if (binding.validFrom !== undefined) lines.push(`    validFrom: ${yamlScalar(binding.validFrom)}`);
    if (binding.validUntil !== undefined) lines.push(`    validUntil: ${yamlScalar(binding.validUntil)}`);
    if (binding.provenance !== undefined) lines.push(`    provenance: ${yamlScalar(binding.provenance)}`);
  }
  if (canonical.requirements.length > 0) lines.push('requirements:');
  for (const requirement of canonical.requirements) lines.push(`  - ${yamlScalar(requirement)}`);
  return `${lines.join('\n')}\n`;
}

function yamlKey(value: string): string {
  return /^[A-Za-z0-9_./][A-Za-z0-9_./-]*$/u.test(value) ? value : JSON.stringify(value);
}

function yamlScalar(value: string): string {
  if (value.length === 0) return '""';
  if (/^(true|false|null|~)$/iu.test(value) || /^-?(0|[1-9][0-9]*)$/.test(value)) return JSON.stringify(value);
  if (/[\u0000-\u001f\u007f\u2028\u2029]|[:#{}[\],&*!|>'"%@`]|^\s|\s$|^(?:-|-\s|\?(?:\s|$))/u.test(value)) {
    return JSON.stringify(value);
  }
  return value;
}
