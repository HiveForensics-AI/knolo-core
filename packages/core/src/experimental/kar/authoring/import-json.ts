import { CEG_IMPORT_MAP_FORMAT, CEG_SOURCE_VERSION } from './constants.js';
import {
  diagnostic,
  isReservedObjectKey,
  sortDiagnostics,
  type CegDiagnostic,
} from './diagnostics.js';
import {
  canonicalCegSource,
  type CegEvidenceSelector,
  type CegSourceV1,
} from './model.js';

type OwnReadResult =
  | { ok: true; present: false; value: undefined }
  | { ok: true; present: true; value: unknown }
  | { ok: false };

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
      return {
        ok: true,
        present: true,
        value: Reflect.apply(desc.get, target, []),
      };
    } catch {
      return { ok: false };
    }
  }
  return { ok: true, present: true, value: undefined };
}

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function readArrayLength(value: unknown[]): number | null {
  const res = readOwnProperty(value, 'length');
  if (!res.ok || !res.present) return null;
  const len = res.value;
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0) ||
    len > 0xffffffff
  ) {
    return null;
  }
  return len;
}

function safeEnumerableOwnKeys(
  record: Record<string, unknown>
): string[] | null {
  try {
    return Object.keys(record);
  } catch {
    return null;
  }
}

export function importJsonGraph(
  input: unknown,
  mappingInput: unknown
):
  | { ok: true; source: CegSourceV1; diagnostics: CegDiagnostic[] }
  | { ok: false; diagnostics: CegDiagnostic[] } {
  const mapping = interpretMapping(mappingInput);
  if (!mapping.ok) return mapping;
  const diagnostics: CegDiagnostic[] = [];
  const concepts: CegSourceV1['concepts'] = {};
  const evidence: CegSourceV1['evidence'] = {};
  const relations: CegSourceV1['relations'] = [];
  const bindings: CegSourceV1['bindings'] = [];
  if (mapping.value.concepts) {
    const rows = rowsAt(
      input,
      mapping.value.concepts.path,
      'concepts',
      diagnostics
    );
    for (const row of rows ?? []) {
      const name = readString(
        row,
        mapping.value.concepts.name,
        'concepts.name',
        diagnostics
      );
      if (
        !name ||
        rejectReserved(
          name,
          `concepts.${name}`,
          'Imported concept',
          diagnostics
        )
      )
        continue;
      if (Object.prototype.hasOwnProperty.call(concepts, name)) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_DUPLICATE_CONCEPT',
            `concepts.${name}`,
            `Duplicate imported concept "${name}".`
          )
        );
        continue;
      }
      const label = mapping.value.concepts.label
        ? readOptionalString(
            row,
            mapping.value.concepts.label,
            'concepts.label',
            diagnostics
          )
        : undefined;
      concepts[name] = label === undefined ? {} : { label };
    }
  }
  if (mapping.value.relations) {
    const rows = rowsAt(
      input,
      mapping.value.relations.path,
      'relations',
      diagnostics
    );
    for (const row of rows ?? []) {
      const from = readString(
        row,
        mapping.value.relations.from,
        'relations.from',
        diagnostics
      );
      const type = readString(
        row,
        mapping.value.relations.type,
        'relations.type',
        diagnostics
      );
      const to = readString(
        row,
        mapping.value.relations.to,
        'relations.to',
        diagnostics
      );
      const badFrom = from
        ? rejectReserved(
            from,
            'relations.from',
            'Imported relation endpoint',
            diagnostics
          )
        : false;
      const badTo = to
        ? rejectReserved(
            to,
            'relations.to',
            'Imported relation endpoint',
            diagnostics
          )
        : false;
      if (!badFrom && !badTo && from && type && to)
        relations.push({ from, type, to });
    }
  }
  if (mapping.value.evidence) {
    const spec = mapping.value.evidence;
    const rows = rowsAt(input, spec.path, 'evidence', diagnostics);
    for (const row of rows ?? []) {
      const alias = readString(row, spec.alias, 'evidence.alias', diagnostics);
      if (
        !alias ||
        rejectReserved(
          alias,
          `evidence.${alias}`,
          'Imported evidence alias',
          diagnostics
        )
      )
        continue;
      const selector = selectorFromRow(row, spec, diagnostics);
      if (!selector) continue;
      if (Object.prototype.hasOwnProperty.call(evidence, alias)) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_DUPLICATE_EVIDENCE',
            `evidence.${alias}`,
            `Duplicate imported evidence "${alias}".`
          )
        );
        continue;
      }
      evidence[alias] = selector;
    }
  }
  if (mapping.value.bindings) {
    const spec = mapping.value.bindings;
    const rows = rowsAt(input, spec.path, 'bindings', diagnostics);
    for (const row of rows ?? []) {
      const concept = readString(
        row,
        spec.concept,
        'bindings.concept',
        diagnostics
      );
      const evidenceAlias = readString(
        row,
        spec.evidence,
        'bindings.evidence',
        diagnostics
      );
      if (!concept || !evidenceAlias) continue;
      const badConcept = rejectReserved(
        concept,
        'bindings.concept',
        'Imported binding concept',
        diagnostics
      );
      const badEvidence = rejectReserved(
        evidenceAlias,
        'bindings.evidence',
        'Imported binding evidence',
        diagnostics
      );
      if (badConcept || badEvidence) continue;
      const requirements = spec.requirements
        ? readRequirements(row, spec.requirements, diagnostics)
        : [];
      const binding: CegSourceV1['bindings'][number] = {
        concept,
        evidence: evidenceAlias,
        requirements,
      };
      if (spec.authority) {
        const authority = readOptionalNumber(
          row,
          spec.authority,
          'bindings.authority',
          diagnostics
        );
        if (authority !== undefined) binding.authority = authority;
      }
      if (spec.validFrom) {
        const validFrom = readOptionalString(
          row,
          spec.validFrom,
          'bindings.validFrom',
          diagnostics
        );
        if (validFrom !== undefined) binding.validFrom = validFrom;
      }
      if (spec.validUntil) {
        const validUntil = readOptionalString(
          row,
          spec.validUntil,
          'bindings.validUntil',
          diagnostics
        );
        if (validUntil !== undefined) binding.validUntil = validUntil;
      }
      if (spec.provenance) {
        const provenance = readOptionalString(
          row,
          spec.provenance,
          'bindings.provenance',
          diagnostics
        );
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
  evidence?: {
    path: string;
    alias: string;
    objectId?: string;
    source?: string;
    namespace?: string;
    locator?: string;
  };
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

const MAPPING_TOP_KEYS = new Set([
  'format',
  'concepts',
  'relations',
  'evidence',
  'bindings',
]);

function interpretMapping(
  value: unknown
):
  | { ok: true; value: ImportMapping }
  | { ok: false; diagnostics: CegDiagnostic[] } {
  if (!isRecord(value)) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'mapping',
          'Mapping format must be ceg-import-map-1.'
        ),
      ],
    };
  }
  const formatRes = ownFieldResult(value, 'format');
  if (!formatRes.ok || formatRes.value !== CEG_IMPORT_MAP_FORMAT) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'mapping',
          'Mapping format must be ceg-import-map-1.'
        ),
      ],
    };
  }
  const topKeys = safeEnumerableOwnKeys(value);
  if (!topKeys) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'mapping',
          'Mapping object could not be inspected.'
        ),
      ],
    };
  }
  const diagnostics: CegDiagnostic[] = [];
  for (const key of topKeys) {
    if (!MAPPING_TOP_KEYS.has(key)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          `mapping.${key}`,
          `Unknown mapping field "${key}".`
        )
      );
    }
  }
  const parsed: ImportMapping = {
    format: CEG_IMPORT_MAP_FORMAT,
    concepts: readSpec(
      value,
      'concepts',
      ['path', 'name'],
      ['label'],
      diagnostics
    ),
    relations: readSpec(
      value,
      'relations',
      ['path', 'from', 'type', 'to'],
      [],
      diagnostics
    ),
    evidence: readSpec(
      value,
      'evidence',
      ['path', 'alias'],
      ['objectId', 'source', 'namespace', 'locator'],
      diagnostics
    ),
    bindings: readSpec(
      value,
      'bindings',
      ['path', 'concept', 'evidence'],
      ['requirements', 'authority', 'validFrom', 'validUntil', 'provenance'],
      diagnostics
    ),
  };
  if (parsed.evidence) {
    const strategies = [
      parsed.evidence.objectId,
      parsed.evidence.source,
      parsed.evidence.locator,
    ].filter(Boolean).length;
    if (strategies !== 1) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_EVIDENCE_SELECTOR',
          'mapping.evidence',
          'Evidence mapping must specify exactly one of objectId, source, or locator.'
        )
      );
    }
    if (parsed.evidence.namespace && !parsed.evidence.source) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_EVIDENCE_SELECTOR',
          'mapping.evidence.namespace',
          'Evidence mapping namespace requires source.'
        )
      );
    }
  }
  return diagnostics.length > 0
    ? { ok: false, diagnostics: sortDiagnostics(diagnostics) }
    : { ok: true, value: parsed };
}

function readSpec<T>(
  root: Record<string, unknown>,
  section: string,
  required: readonly string[],
  optional: readonly string[],
  diagnostics: CegDiagnostic[]
): T | undefined {
  const rawRes = ownFieldResult(root, section);
  if (!rawRes.ok) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        `mapping.${section}`,
        `Mapping ${section} could not be read.`
      )
    );
    return undefined;
  }
  const raw = rawRes.value;
  if (raw === undefined) return undefined;
  if (!isRecord(raw)) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        `mapping.${section}`,
        `Mapping ${section} must be an object.`
      )
    );
    return undefined;
  }
  const rawKeys = safeEnumerableOwnKeys(raw);
  if (!rawKeys) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        `mapping.${section}`,
        `Mapping ${section} could not be inspected.`
      )
    );
    return undefined;
  }
  const allowed = new Set<string>([...required, ...optional]);
  let hasUnknown = false;
  for (const key of rawKeys) {
    if (!allowed.has(key)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          `mapping.${section}.${key}`,
          `Unknown mapping ${section} field "${key}".`
        )
      );
      hasUnknown = true;
    }
  }
  if (hasUnknown) return undefined;
  const spec: Record<string, string> = {};
  for (const key of [...required, ...optional]) {
    const valRes = ownFieldResult(raw, key);
    if (!valRes.ok) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          `mapping.${section}.${key}`,
          `Mapping ${section}.${key} could not be read.`
        )
      );
      return undefined;
    }
    const val = valRes.value;
    if (!required.includes(key) && val === undefined) continue;
    if (typeof val !== 'string' || (key !== 'path' && val.length === 0)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          `mapping.${section}.${key}`,
          `Mapping ${section}.${key} must be a string.`
        )
      );
      return undefined;
    }
    spec[key] = val;
  }
  return spec as T;
}

function rowsAt(
  input: unknown,
  path: string,
  label: string,
  diagnostics: CegDiagnostic[]
): Record<string, unknown>[] | null {
  const located = valueAt(input, path);
  if (!located.ok) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_IMPORT_FIELD',
        path,
        `Mapping path "${path}" for ${label} could not be read.`
      )
    );
    return null;
  }
  const value = located.value;
  if (!isArraySafe(value)) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_IMPORT_FIELD',
        path,
        `Mapping path "${path}" for ${label} is not an array.`
      )
    );
    return null;
  }
  const len = readArrayLength(value);
  if (len === null) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_IMPORT_FIELD',
        label,
        `Array length for ${label} is invalid.`
      )
    );
    return null;
  }
  const rows: Record<string, unknown>[] = [];
  for (let index = 0; index < len; index += 1) {
    if (readArrayLength(value) !== len) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_IMPORT_FIELD',
          label,
          `Array length for ${label} changed during import.`
        )
      );
      return null;
    }
    const elem = readOwnProperty(value, index);
    if (!elem.ok) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_IMPORT_FIELD',
          `${label}[${index}]`,
          `Row at ${label}[${index}] could not be read.`
        )
      );
      return null;
    }
    if (!elem.present) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_IMPORT_FIELD',
          `${label}[${index}]`,
          `Sparse row at ${label}[${index}] is not allowed.`
        )
      );
      return null;
    }
    if (readArrayLength(value) !== len) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_IMPORT_FIELD',
          label,
          `Array length for ${label} changed during import.`
        )
      );
      return null;
    }
    if (!isRecord(elem.value)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_IMPORT_FIELD',
          `${label}[${index}]`,
          `Row at ${label}[${index}] must be an object.`
        )
      );
      continue;
    }
    rows.push(elem.value);
  }
  if (readArrayLength(value) !== len) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_IMPORT_FIELD',
        label,
        `Array length for ${label} changed during import.`
      )
    );
    return null;
  }
  return rows;
}

function valueAt(
  input: unknown,
  path: string
): { ok: true; value: unknown } | { ok: false } {
  if (path.length === 0) return { ok: true, value: input };
  let cursor = input;
  for (const part of path.split('.')) {
    if (isReservedObjectKey(part) || !isRecord(cursor))
      return { ok: true, value: undefined };
    const step = readOwnProperty(cursor, part);
    if (!step.ok) return { ok: false };
    if (!step.present) return { ok: true, value: undefined };
    cursor = step.value;
  }
  return { ok: true, value: cursor };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    if (Object.prototype.toString.call(value) !== '[object Object]')
      return false;
    if (
      value instanceof Date ||
      value instanceof Map ||
      value instanceof Set ||
      value instanceof RegExp ||
      value instanceof Error ||
      value instanceof ArrayBuffer ||
      ArrayBuffer.isView(value)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function ownFieldResult(
  row: Record<string, unknown>,
  field: string
): OwnReadResult {
  if (isReservedObjectKey(field))
    return { ok: true, present: false, value: undefined };
  return readOwnProperty(row, field);
}

function rejectReserved(
  value: string,
  path: string,
  label: string,
  diagnostics: CegDiagnostic[]
): boolean {
  if (!isReservedObjectKey(value)) return false;
  diagnostics.push(
    diagnostic(
      'error',
      'CEG_INVALID_IDENTIFIER',
      path,
      `${label} "${value}" is a reserved key.`
    )
  );
  return true;
}

function readString(
  row: Record<string, unknown>,
  field: string,
  path: string,
  diagnostics: CegDiagnostic[]
): string | null {
  const res = ownFieldResult(row, field);
  if (!res.ok) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_IMPORT_FIELD',
        path,
        `Field "${field}" could not be read.`
      )
    );
    return null;
  }
  const value = res.value;
  if (typeof value !== 'string' || value.length === 0) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_IMPORT_FIELD',
        path,
        `Field "${field}" must be a non-empty string.`
      )
    );
    return null;
  }
  return value;
}

function readOptionalString(
  row: Record<string, unknown>,
  field: string,
  path: string,
  diagnostics: CegDiagnostic[]
): string | undefined {
  const res = ownFieldResult(row, field);
  if (!res.ok) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_IMPORT_FIELD',
        path,
        `Optional field "${field}" could not be read.`
      )
    );
    return undefined;
  }
  const value = res.value;
  if (value === undefined) return undefined;
  if (typeof value !== 'string') {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_IMPORT_FIELD',
        path,
        `Optional field "${field}" must be a string when present.`
      )
    );
    return undefined;
  }
  return value;
}

function readOptionalNumber(
  row: Record<string, unknown>,
  field: string,
  path: string,
  diagnostics: CegDiagnostic[]
): number | undefined {
  const res = ownFieldResult(row, field);
  if (!res.ok) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_IMPORT_FIELD',
        path,
        `Optional field "${field}" could not be read.`
      )
    );
    return undefined;
  }
  const value = res.value;
  if (value === undefined) return undefined;
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    Object.is(value, -0)
  ) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_IMPORT_FIELD',
        path,
        `Optional field "${field}" must be a safe integer when present.`
      )
    );
    return undefined;
  }
  return value;
}

function readRequirements(
  row: Record<string, unknown>,
  field: string,
  diagnostics: CegDiagnostic[]
): string[] {
  const res = ownFieldResult(row, field);
  if (!res.ok) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_IMPORT_FIELD',
        field,
        `Field "${field}" could not be read.`
      )
    );
    return [];
  }
  const value = res.value;
  if (typeof value === 'string') {
    if (value.trim().length > 0) return [value];
  } else if (isArraySafe(value)) {
    const len = readArrayLength(value);
    if (len !== null) {
      const out: string[] = [];
      let valid = true;
      for (let i = 0; i < len; i += 1) {
        if (readArrayLength(value) !== len) {
          valid = false;
          break;
        }
        const elem = readOwnProperty(value, i);
        if (!elem.ok || !elem.present || readArrayLength(value) !== len) {
          valid = false;
          break;
        }
        const item = elem.value;
        if (typeof item !== 'string' || item.trim().length === 0) {
          valid = false;
          break;
        }
        out.push(item);
      }
      if (valid && readArrayLength(value) === len) return out;
    }
  }
  diagnostics.push(
    diagnostic(
      'error',
      'CEG_IMPORT_FIELD',
      field,
      `Field "${field}" must be a non-empty string or an array of non-empty strings.`
    )
  );
  return [];
}

function selectorFromRow(
  row: Record<string, unknown>,
  spec: NonNullable<ImportMapping['evidence']>,
  diagnostics: CegDiagnostic[]
): CegEvidenceSelector | null {
  if (spec.objectId) {
    const objectId = readString(
      row,
      spec.objectId,
      'evidence.objectId',
      diagnostics
    );
    return objectId ? { objectId } : null;
  }
  if (spec.locator) {
    const locator = readString(
      row,
      spec.locator,
      'evidence.locator',
      diagnostics
    );
    return locator ? { locator } : null;
  }
  if (spec.source) {
    const source = readString(row, spec.source, 'evidence.source', diagnostics);
    if (!source) return null;
    if (!spec.namespace) return { source };
    const namespace = readOptionalString(
      row,
      spec.namespace,
      'evidence.namespace',
      diagnostics
    );
    return namespace === undefined ? { source } : { source, namespace };
  }
  diagnostics.push(
    diagnostic(
      'error',
      'CEG_EVIDENCE_SELECTOR',
      'evidence',
      'Evidence mapping needs objectId, source, or locator.'
    )
  );
  return null;
}
