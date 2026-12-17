import { CEG_IMPORT_MAP_FORMAT, CEG_SOURCE_VERSION } from './constants.js';
import { diagnostic, isReservedObjectKey, sortDiagnostics, type CegDiagnostic } from './diagnostics.js';
import { canonicalCegSource, type CegEvidenceSelector, type CegSourceV1 } from './model.js';

export function importJsonGraph(
  input: unknown,
  mappingInput: unknown,
): { ok: true; source: CegSourceV1; diagnostics: CegDiagnostic[] } | { ok: false; diagnostics: CegDiagnostic[] } {
  const mapping = interpretMapping(mappingInput);
  if (!mapping.ok) return mapping;
  const diagnostics: CegDiagnostic[] = [];
  const concepts: CegSourceV1['concepts'] = {};
  const evidence: CegSourceV1['evidence'] = {};
  const relations: CegSourceV1['relations'] = [];
  const bindings: CegSourceV1['bindings'] = [];
  if (mapping.value.concepts) {
    const rows = rowsAt(input, mapping.value.concepts.path, 'concepts', diagnostics);
    for (const row of rows ?? []) {
      const name = readString(row, mapping.value.concepts.name, 'concepts.name', diagnostics);
      if (!name || rejectReserved(name, `concepts.${name}`, 'Imported concept', diagnostics)) continue;
      if (Object.prototype.hasOwnProperty.call(concepts, name)) {
        diagnostics.push(diagnostic('error', 'CEG_DUPLICATE_CONCEPT', `concepts.${name}`, `Duplicate imported concept "${name}".`));
        continue;
      }
      const label = mapping.value.concepts.label ? readOptionalString(row, mapping.value.concepts.label) : undefined;
      concepts[name] = label === undefined ? {} : { label };
    }
  }
  if (mapping.value.relations) {
    const rows = rowsAt(input, mapping.value.relations.path, 'relations', diagnostics);
    for (const row of rows ?? []) {
      const from = readString(row, mapping.value.relations.from, 'relations.from', diagnostics);
      const type = readString(row, mapping.value.relations.type, 'relations.type', diagnostics);
      const to = readString(row, mapping.value.relations.to, 'relations.to', diagnostics);
      const badFrom = from ? rejectReserved(from, 'relations.from', 'Imported relation endpoint', diagnostics) : false;
      const badTo = to ? rejectReserved(to, 'relations.to', 'Imported relation endpoint', diagnostics) : false;
      if (!badFrom && !badTo && from && type && to) relations.push({ from, type, to });
    }
  }
  if (mapping.value.evidence) {
    const spec = mapping.value.evidence;
    const rows = rowsAt(input, spec.path, 'evidence', diagnostics);
    for (const row of rows ?? []) {
      const alias = readString(row, spec.alias, 'evidence.alias', diagnostics);
      if (!alias || rejectReserved(alias, `evidence.${alias}`, 'Imported evidence alias', diagnostics)) continue;
      const selector = selectorFromRow(row, spec, diagnostics);
      if (!selector) continue;
      if (Object.prototype.hasOwnProperty.call(evidence, alias)) {
        diagnostics.push(diagnostic('error', 'CEG_DUPLICATE_EVIDENCE', `evidence.${alias}`, `Duplicate imported evidence "${alias}".`));
        continue;
      }
      evidence[alias] = selector;
    }
  }
  if (mapping.value.bindings) {
    const spec = mapping.value.bindings;
    const rows = rowsAt(input, spec.path, 'bindings', diagnostics);
    for (const row of rows ?? []) {
      const concept = readString(row, spec.concept, 'bindings.concept', diagnostics);
      const evidenceAlias = readString(row, spec.evidence, 'bindings.evidence', diagnostics);
      if (!concept || !evidenceAlias) continue;
      const badConcept = rejectReserved(concept, 'bindings.concept', 'Imported binding concept', diagnostics);
      const badEvidence = rejectReserved(evidenceAlias, 'bindings.evidence', 'Imported binding evidence', diagnostics);
      if (badConcept || badEvidence) continue;
      const requirements = spec.requirements ? readRequirements(row, spec.requirements, diagnostics) : [];
      const binding: CegSourceV1['bindings'][number] = { concept, evidence: evidenceAlias, requirements };
      if (spec.authority) {
        const authority = readOptionalNumber(row, spec.authority);
        if (authority !== undefined) binding.authority = authority;
      }
      if (spec.validFrom) {
        const validFrom = readOptionalString(row, spec.validFrom);
        if (validFrom !== undefined) binding.validFrom = validFrom;
      }
      if (spec.validUntil) {
        const validUntil = readOptionalString(row, spec.validUntil);
        if (validUntil !== undefined) binding.validUntil = validUntil;
      }
      if (spec.provenance) {
        const provenance = readOptionalString(row, spec.provenance);
        if (provenance !== undefined) binding.provenance = provenance;
      }
      bindings.push(binding);
    }
  }
  if (diagnostics.some((item) => item.severity === 'error')) {
    return { ok: false, diagnostics: sortDiagnostics(diagnostics) };
  }
  return {
    ok: true,
    source: canonicalCegSource({
      format: CEG_SOURCE_VERSION,
      concepts,
      evidence,
      relations,
      bindings,
      requirements: [],
    }),
    diagnostics: sortDiagnostics(diagnostics),
  };
}

type ImportMapping = {
  format: typeof CEG_IMPORT_MAP_FORMAT;
  concepts?: { path: string; name: string; label?: string };
  relations?: { path: string; from: string; type: string; to: string };
  evidence?: { path: string; alias: string; objectId?: string; source?: string; namespace?: string; locator?: string };
  bindings?: {
    path: string;
    concept: string;
    evidence: string;
    requirements?: string;
    authority?: string;
    validFrom?: string;
    validUntil?: string;
    provenance?: string;
  };
};

function interpretMapping(value: unknown): { ok: true; value: ImportMapping } | { ok: false; diagnostics: CegDiagnostic[] } {
  if (!isRecord(value) || ownField(value, 'format') !== CEG_IMPORT_MAP_FORMAT) {
    return { ok: false, diagnostics: [diagnostic('error', 'CEG_SOURCE_INVALID', 'mapping', 'Mapping format must be ceg-import-map-1.')] };
  }
  const diagnostics: CegDiagnostic[] = [];
  const parsed: ImportMapping = {
    format: CEG_IMPORT_MAP_FORMAT,
    concepts: readSpec(value, 'concepts', ['path', 'name'], ['label'], diagnostics),
    relations: readSpec(value, 'relations', ['path', 'from', 'type', 'to'], [], diagnostics),
    evidence: readSpec(value, 'evidence', ['path', 'alias'], ['objectId', 'source', 'namespace', 'locator'], diagnostics),
    bindings: readSpec(value, 'bindings', ['path', 'concept', 'evidence'], ['requirements', 'authority', 'validFrom', 'validUntil', 'provenance'], diagnostics),
  };
  return diagnostics.length > 0 ? { ok: false, diagnostics: sortDiagnostics(diagnostics) } : { ok: true, value: parsed };
}

function readSpec<T>(root: Record<string, unknown>, section: string, required: readonly string[], optional: readonly string[], diagnostics: CegDiagnostic[]): T | undefined {
  const raw = ownField(root, section);
  if (raw === undefined) return undefined;
  if (!isRecord(raw)) {
    diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', `mapping.${section}`, `Mapping ${section} must be an object.`));
    return undefined;
  }
  const spec: Record<string, string> = {};
  for (const key of [...required, ...optional]) {
    const val = ownField(raw, key);
    if (!required.includes(key) && val === undefined) continue;
    if (typeof val !== 'string' || (key !== 'path' && val.length === 0)) {
      diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', `mapping.${section}.${key}`, `Mapping ${section}.${key} must be a string.`));
      return undefined;
    }
    spec[key] = val;
  }
  return spec as T;
}

function rowsAt(input: unknown, path: string, label: string, diagnostics: CegDiagnostic[]): Record<string, unknown>[] | null {
  const value = valueAt(input, path);
  if (!Array.isArray(value)) {
    diagnostics.push(diagnostic('error', 'CEG_IMPORT_FIELD', path, `Mapping path "${path}" for ${label} is not an array.`));
    return null;
  }
  const rows: Record<string, unknown>[] = [];
  for (let index = 0; index < value.length; index += 1) {
    if (!Object.prototype.hasOwnProperty.call(value, index) || !isRecord(value[index])) {
      diagnostics.push(diagnostic('error', 'CEG_IMPORT_FIELD', `${path}[${index}]`, `Mapping path "${path}" for ${label} must contain objects.`));
      continue;
    }
    rows.push(value[index] as Record<string, unknown>);
  }
  return rows;
}

function valueAt(input: unknown, path: string): unknown {
  if (path.length === 0) return input;
  let cursor = input;
  for (const part of path.split('.')) {
    if (isReservedObjectKey(part) || !isRecord(cursor) || !Object.prototype.hasOwnProperty.call(cursor, part)) return undefined;
    cursor = cursor[part];
  }
  return cursor;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function ownField(row: Record<string, unknown>, field: string): unknown {
  return isReservedObjectKey(field) || !Object.prototype.hasOwnProperty.call(row, field) ? undefined : row[field];
}

function rejectReserved(value: string, path: string, label: string, diagnostics: CegDiagnostic[]): boolean {
  if (!isReservedObjectKey(value)) return false;
  diagnostics.push(diagnostic('error', 'CEG_INVALID_IDENTIFIER', path, `${label} "${value}" is a reserved key.`));
  return true;
}

function readString(row: Record<string, unknown>, field: string, path: string, diagnostics: CegDiagnostic[]): string | null {
  const value = ownField(row, field);
  if (typeof value !== 'string' || value.length === 0) {
    diagnostics.push(diagnostic('error', 'CEG_IMPORT_FIELD', path, `Field "${field}" must be a non-empty string.`));
    return null;
  }
  return value;
}

function readOptionalString(row: Record<string, unknown>, field: string): string | undefined {
  const value = ownField(row, field);
  return typeof value === 'string' ? value : undefined;
}

function readOptionalNumber(row: Record<string, unknown>, field: string): number | undefined {
  const value = ownField(row, field);
  return typeof value === 'number' && Number.isSafeInteger(value) ? value : undefined;
}

function readRequirements(row: Record<string, unknown>, field: string, diagnostics: CegDiagnostic[]): string[] {
  const value = ownField(row, field);
  if (typeof value === 'string') return [value];
  if (Array.isArray(value) && Array.from(value, (_, i) => Object.prototype.hasOwnProperty.call(value, i) && typeof value[i] === 'string').every(Boolean)) {
    return [...value];
  }
  diagnostics.push(diagnostic('error', 'CEG_IMPORT_FIELD', field, `Field "${field}" must be a string or an array of strings.`));
  return [];
}

function selectorFromRow(
  row: Record<string, unknown>,
  spec: NonNullable<ImportMapping['evidence']>,
  diagnostics: CegDiagnostic[],
): CegEvidenceSelector | null {
  if (spec.objectId) {
    const objectId = readString(row, spec.objectId, 'evidence.objectId', diagnostics);
    return objectId ? { objectId } : null;
  }
  if (spec.locator) {
    const locator = readString(row, spec.locator, 'evidence.locator', diagnostics);
    return locator ? { locator } : null;
  }
  if (spec.source) {
    const source = readString(row, spec.source, 'evidence.source', diagnostics);
    if (!source) return null;
    if (!spec.namespace) return { source };
    const namespace = readOptionalString(row, spec.namespace);
    return namespace === undefined ? { source } : { source, namespace };
  }
  diagnostics.push(diagnostic('error', 'CEG_EVIDENCE_SELECTOR', 'evidence', 'Evidence mapping needs objectId, source, or locator.'));
  return null;
}
