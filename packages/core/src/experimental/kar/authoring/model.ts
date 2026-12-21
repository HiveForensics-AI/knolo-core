import { CEG_SOURCE_VERSION, type CegLimits } from './constants.js';
import { diagnostic, hasErrors, isReservedObjectKey, sortDiagnostics, type CegDiagnostic } from './diagnostics.js';

export type CegEvidenceSelector =
  | { objectId: string }
  | { source: string; namespace?: string }
  | { locator: string }
  | { meta: Record<string, string> };

export type CegConcept = {
  label?: string;
  note?: string;
};

export type CegRelationSource = {
  from: string;
  type: string;
  to: string;
};

export type CegBindingSource = {
  concept: string;
  evidence: string;
  requirements: string[];
  authority?: number;
  unauthorized?: boolean;
  validFrom?: string;
  validUntil?: string;
  provenance?: string;
};

/** Normative authoring object. YAML and JSON are surfaces over this value. */
export type CegSourceV1 = {
  format: typeof CEG_SOURCE_VERSION;
  concepts: Record<string, CegConcept>;
  evidence: Record<string, CegEvidenceSelector>;
  relations: CegRelationSource[];
  bindings: CegBindingSource[];
  requirements: string[];
};

export type CegSourceFragment = {
  concepts?: Record<string, CegConcept>;
  evidence?: Record<string, CegEvidenceSelector>;
  relations?: CegRelationSource[];
  bindings?: CegBindingSource[];
  requirements?: string[];
};

export type InterpretedSource =
  | { ok: true; source: CegSourceV1; diagnostics: CegDiagnostic[] }
  | { ok: false; diagnostics: CegDiagnostic[] };

const TOP_KEYS = ['format', 'concepts', 'evidence', 'relations', 'bindings', 'requirements'] as const;
const CONCEPT_KEYS = ['label', 'note'] as const;
const RELATION_KEYS = ['from', 'type', 'to'] as const;
const BINDING_KEYS = ['concept', 'evidence', 'requirements', 'authority', 'unauthorized', 'validFrom', 'validUntil', 'provenance'] as const;
const SELECTOR_KEYS = ['objectId', 'source', 'namespace', 'locator', 'meta'] as const;

export function interpretCegSource(value: unknown, limits: CegLimits): InterpretedSource {
  const diagnostics: CegDiagnostic[] = [];
  if (!isRecord(value)) {
    return { ok: false, diagnostics: [diagnostic('error', 'CEG_SOURCE_INVALID', '', 'CEG Source must be an object.')] };
  }
  unknownKeys(value, TOP_KEYS, '', diagnostics);
  if (ownProp(value, 'format') !== CEG_SOURCE_VERSION) {
    diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', 'format', 'format must be ceg-source-1.'));
  }
  const concepts = interpretConcepts(ownProp(value, 'concepts'), limits, diagnostics);
  const evidence = interpretEvidence(ownProp(value, 'evidence'), limits, diagnostics);
  const relations = interpretRelations(ownProp(value, 'relations'), limits, diagnostics);
  const bindings = interpretBindings(ownProp(value, 'bindings'), limits, diagnostics);
  const requirements = interpretNameList(ownProp(value, 'requirements'), 'requirements', limits, diagnostics);
  if (hasErrors(diagnostics) || !concepts || !evidence || !relations || !bindings || !requirements) {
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
      requirements,
    }),
    diagnostics: sortDiagnostics(diagnostics),
  };
}

export function canonicalCegSource(source: CegSourceV1): CegSourceV1 {
  const concepts: CegSourceV1['concepts'] = {};
  for (const name of sortedKeys(source.concepts)) {
    const concept = source.concepts[name];
    if (!concept) continue;
    const next: CegConcept = {};
    if (concept.label !== undefined) next.label = concept.label;
    if (concept.note !== undefined) next.note = concept.note;
    concepts[name] = next;
  }
  const evidence: CegSourceV1['evidence'] = {};
  for (const alias of sortedKeys(source.evidence)) {
    const selector = source.evidence[alias];
    if (selector) evidence[alias] = canonicalSelector(selector);
  }
  const relations = [...source.relations].sort(compareRelations);
  const bindings = source.bindings.map((binding) => ({
    ...binding,
    requirements: [...binding.requirements].sort(compareText),
  })).sort(compareBindings);
  return {
    format: CEG_SOURCE_VERSION,
    concepts,
    evidence,
    relations,
    bindings,
    requirements: [...source.requirements].sort(compareText),
  };
}

export function compareText(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

function interpretConcepts(
  value: unknown,
  limits: CegLimits,
  diagnostics: CegDiagnostic[],
): Record<string, CegConcept> | null {
  if (value === undefined || value === null) return {};
  if (!isRecord(value)) {
    diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', 'concepts', 'concepts must be an object.'));
    return null;
  }
  const names = Object.keys(value);
  if (names.length > limits.maxConcepts) {
    diagnostics.push(diagnostic('error', 'CEG_LIMIT_EXCEEDED', 'concepts', `concepts exceed ${limits.maxConcepts}.`));
    return null;
  }
  const concepts: Record<string, CegConcept> = {};
  for (const name of names) {
    if (isReservedObjectKey(name) || !validIdentifier(name, limits.maxIdentifierLength)) {
      diagnostics.push(diagnostic('error', 'CEG_INVALID_IDENTIFIER', `concepts.${name}`, 'Concept name is empty, reserved, too long, or contains controls.'));
      continue;
    }
    const raw = value[name];
    if (raw === null) {
      concepts[name] = {};
      continue;
    }
    if (!isRecord(raw)) {
      diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', `concepts.${name}`, 'A concept must be an object.'));
      continue;
    }
    unknownKeys(raw, CONCEPT_KEYS, `concepts.${name}`, diagnostics);
    const concept: CegConcept = {};
    const label = ownProp(raw, 'label');
    if (label !== undefined) {
      if (!validLabel(label, limits.maxLabelLength)) {
        diagnostics.push(diagnostic('error', 'CEG_INVALID_IDENTIFIER', `concepts.${name}.label`, 'Concept label is not a supported string.'));
      } else concept.label = label;
    }
    const note = ownProp(raw, 'note');
    if (note !== undefined) {
      if (!validLabel(note, limits.maxLabelLength)) {
        diagnostics.push(diagnostic('error', 'CEG_INVALID_IDENTIFIER', `concepts.${name}.note`, 'Concept note is not a supported string.'));
      } else concept.note = note;
    }
    concepts[name] = concept;
  }
  return concepts;
}

function interpretEvidence(
  value: unknown,
  limits: CegLimits,
  diagnostics: CegDiagnostic[],
): Record<string, CegEvidenceSelector> | null {
  if (value === undefined || value === null) return {};
  if (!isRecord(value)) {
    diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', 'evidence', 'evidence must be an object.'));
    return null;
  }
  const aliases = Object.keys(value);
  if (aliases.length > limits.maxBindings) {
    diagnostics.push(diagnostic('error', 'CEG_LIMIT_EXCEEDED', 'evidence', `evidence aliases exceed ${limits.maxBindings}.`));
    return null;
  }
  const evidence: Record<string, CegEvidenceSelector> = {};
  for (const alias of aliases) {
    if (isReservedObjectKey(alias) || !validIdentifier(alias, limits.maxIdentifierLength)) {
      diagnostics.push(diagnostic('error', 'CEG_INVALID_IDENTIFIER', `evidence.${alias}`, 'Evidence alias is empty, reserved, too long, or contains controls.'));
      continue;
    }
    const selector = interpretSelector(value[alias], `evidence.${alias}`, limits, diagnostics);
    if (selector) evidence[alias] = selector;
  }
  return evidence;
}

function interpretSelector(
  value: unknown,
  path: string,
  limits: CegLimits,
  diagnostics: CegDiagnostic[],
): CegEvidenceSelector | null {
  if (!isRecord(value)) {
    diagnostics.push(diagnostic('error', 'CEG_EVIDENCE_SELECTOR', path, 'An evidence selector must be an object.'));
    return null;
  }
  unknownKeys(value, SELECTOR_KEYS, path, diagnostics);
  const objectId = ownProp(value, 'objectId');
  const sourceVal = ownProp(value, 'source');
  const locator = ownProp(value, 'locator');
  const metaVal = ownProp(value, 'meta');
  const namespace = ownProp(value, 'namespace');
  const hasObject = objectId !== undefined;
  const hasSource = sourceVal !== undefined;
  const hasLocator = locator !== undefined;
  const hasMeta = metaVal !== undefined;
  const strategies = [hasObject, hasSource, hasLocator, hasMeta].filter(Boolean).length;
  if (strategies !== 1) {
    diagnostics.push(diagnostic('error', 'CEG_EVIDENCE_SELECTOR', path, 'Use exactly one of objectId, source, locator, or meta.'));
    return null;
  }
  if (namespace !== undefined && !hasSource) {
    diagnostics.push(diagnostic('error', 'CEG_EVIDENCE_SELECTOR', `${path}.namespace`, 'namespace is only valid together with source.'));
    return null;
  }
  if (hasObject) {
    if (typeof objectId !== 'string' || !validIdentifier(objectId, limits.maxIdentifierLength)) {
      diagnostics.push(diagnostic('error', 'CEG_EVIDENCE_SELECTOR', `${path}.objectId`, 'objectId must be a non-empty identifier.'));
      return null;
    }
    return { objectId };
  }
  if (hasSource) {
    if (typeof sourceVal !== 'string' || !validText(sourceVal, limits.maxIdentifierLength)) {
      diagnostics.push(diagnostic('error', 'CEG_EVIDENCE_SELECTOR', `${path}.source`, 'source must be a non-empty string without control characters.'));
      return null;
    }
    const selector: CegEvidenceSelector = { source: sourceVal };
    if (namespace !== undefined) {
      if (typeof namespace !== 'string' || !validIdentifier(namespace, limits.maxIdentifierLength)) {
        diagnostics.push(diagnostic('error', 'CEG_EVIDENCE_SELECTOR', `${path}.namespace`, 'namespace must be a non-empty identifier.'));
        return null;
      }
      selector.namespace = namespace;
    }
    return selector;
  }
  if (hasLocator) {
    if (typeof locator !== 'string' || !validText(locator, limits.maxIdentifierLength)) {
      diagnostics.push(diagnostic('error', 'CEG_EVIDENCE_SELECTOR', `${path}.locator`, 'locator must be a non-empty string without control characters.'));
      return null;
    }
    return { locator };
  }
  if (!isRecord(metaVal)) {
    diagnostics.push(diagnostic('error', 'CEG_EVIDENCE_SELECTOR', `${path}.meta`, 'meta must be an object of strings.'));
    return null;
  }
  const meta: Record<string, string> = {};
  const keys = Object.keys(metaVal);
  if (keys.length === 0) {
    diagnostics.push(diagnostic('error', 'CEG_EVIDENCE_SELECTOR', `${path}.meta`, 'meta selector must name at least one field.'));
    return null;
  }
  for (const key of keys) {
    if (isReservedObjectKey(key) || !validIdentifier(key, limits.maxIdentifierLength)) {
      diagnostics.push(diagnostic('error', 'CEG_INVALID_IDENTIFIER', `${path}.meta.${key}`, 'Metadata key is not a supported identifier.'));
      continue;
    }
    const field = metaVal[key];
    if (typeof field !== 'string' || field.length > limits.maxLabelLength || hasControl(field)) {
      diagnostics.push(diagnostic('error', 'CEG_EVIDENCE_SELECTOR', `${path}.meta.${key}`, 'Metadata values must be strings without control characters.'));
      continue;
    }
    meta[key] = field;
  }
  return { meta };
}

function interpretRelations(
  value: unknown,
  limits: CegLimits,
  diagnostics: CegDiagnostic[],
): CegRelationSource[] | null {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', 'relations', 'relations must be an array.'));
    return null;
  }
  if (value.length > limits.maxRelations) {
    diagnostics.push(diagnostic('error', 'CEG_LIMIT_EXCEEDED', 'relations', `relations exceed ${limits.maxRelations}.`));
    return null;
  }
  const relations: CegRelationSource[] = [];
  for (let index = 0; index < value.length; index += 1) {
    const path = `relations[${index}]`;
    const item = Object.prototype.hasOwnProperty.call(value, index) ? value[index] : undefined;
    if (!isRecord(item)) {
      diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', path, 'A relation must be an object.'));
      continue;
    }
    unknownKeys(item, RELATION_KEYS, path, diagnostics);
    const from = ownProp(item, 'from');
    const type = ownProp(item, 'type');
    const to = ownProp(item, 'to');
    if (typeof from !== 'string' || !validIdentifier(from, limits.maxIdentifierLength)) {
      diagnostics.push(diagnostic('error', 'CEG_DANGLING_RELATION', `${path}.from`, 'Relation from must name a concept.'));
    }
    if (typeof to !== 'string' || !validIdentifier(to, limits.maxIdentifierLength)) {
      diagnostics.push(diagnostic('error', 'CEG_DANGLING_RELATION', `${path}.to`, 'Relation to must name a concept.'));
    }
    if (typeof type !== 'string' || type.length === 0 || type.length > limits.maxRelationNameLength || hasControl(type) || /\s/u.test(type)) {
      diagnostics.push(diagnostic('error', 'CEG_INVALID_RELATION', `${path}.type`, 'Relation type must be a non-empty token without spaces.'));
    }
    if (typeof from === 'string' && typeof to === 'string' && typeof type === 'string') {
      relations.push({ from, type, to });
    }
  }
  return relations;
}

function interpretBindings(
  value: unknown,
  limits: CegLimits,
  diagnostics: CegDiagnostic[],
): CegBindingSource[] | null {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', 'bindings', 'bindings must be an array.'));
    return null;
  }
  if (value.length > limits.maxBindings) {
    diagnostics.push(diagnostic('error', 'CEG_LIMIT_EXCEEDED', 'bindings', `bindings exceed ${limits.maxBindings}.`));
    return null;
  }
  const bindings: CegBindingSource[] = [];
  for (let index = 0; index < value.length; index += 1) {
    const path = `bindings[${index}]`;
    const item = Object.prototype.hasOwnProperty.call(value, index) ? value[index] : undefined;
    if (!isRecord(item)) {
      diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', path, 'A binding must be an object.'));
      continue;
    }
    unknownKeys(item, BINDING_KEYS, path, diagnostics);
    const concept = ownProp(item, 'concept');
    if (typeof concept !== 'string' || !validIdentifier(concept, limits.maxIdentifierLength)) {
      diagnostics.push(diagnostic('error', 'CEG_UNKNOWN_CONCEPT', `${path}.concept`, 'Binding concept must name a concept.'));
      continue;
    }
    const evidence = ownProp(item, 'evidence');
    if (typeof evidence !== 'string' || !validIdentifier(evidence, limits.maxIdentifierLength)) {
      diagnostics.push(diagnostic('error', 'CEG_UNKNOWN_EVIDENCE', `${path}.evidence`, 'Binding evidence must name an evidence alias.'));
      continue;
    }
    const reqInput = ownProp(item, 'requirements');
    const requirements = interpretNameList(reqInput ?? [], `${path}.requirements`, limits, diagnostics);
    if (!requirements) continue;
    if (requirements.length > limits.maxRequirementsPerBinding) {
      diagnostics.push(diagnostic('error', 'CEG_LIMIT_EXCEEDED', `${path}.requirements`, `A binding exceeds ${limits.maxRequirementsPerBinding} requirements.`));
      continue;
    }
    const binding: CegBindingSource = { concept, evidence, requirements };
    const authority = ownProp(item, 'authority');
    if (authority !== undefined) {
      if (
        typeof authority !== 'number' ||
        !Number.isSafeInteger(authority) ||
        Object.is(authority, -0)
      ) {
        diagnostics.push(diagnostic('error', 'CEG_INVALID_AUTHORITY', `${path}.authority`, 'authority must be a safe integer.'));
      } else binding.authority = authority;
    }
    const unauthorized = ownProp(item, 'unauthorized');
    if (unauthorized !== undefined) {
      if (typeof unauthorized !== 'boolean') {
        diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', `${path}.unauthorized`, 'unauthorized must be boolean.'));
      } else if (unauthorized) binding.unauthorized = true;
    }
    for (const field of ['validFrom', 'validUntil'] as const) {
      const dateVal = ownProp(item, field);
      if (dateVal === undefined) continue;
      if (typeof dateVal !== 'string' || !isRealDate(dateVal)) {
        diagnostics.push(diagnostic('error', 'CEG_INVALID_VALIDITY', `${path}.${field}`, `${field} must be a real YYYY-MM-DD date.`));
      } else binding[field] = dateVal;
    }
    if (binding.validFrom && binding.validUntil && binding.validFrom >= binding.validUntil) {
      diagnostics.push(diagnostic('error', 'CEG_INVALID_VALIDITY', path, 'validFrom must be earlier than validUntil.'));
    }
    const provenance = ownProp(item, 'provenance');
    if (provenance !== undefined) {
      if (typeof provenance !== 'string' || !validLabel(provenance, limits.maxLabelLength)) {
        diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', `${path}.provenance`, 'provenance must be a short string without control characters.'));
      } else binding.provenance = provenance;
    }
    bindings.push(binding);
  }
  return bindings;
}

function interpretNameList(
  value: unknown,
  path: string,
  limits: CegLimits,
  diagnostics: CegDiagnostic[],
): string[] | null {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', path, 'Expected an array of strings.'));
    return null;
  }
  const names: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== 'string' || !validIdentifier(item, limits.maxIdentifierLength)) {
      diagnostics.push(diagnostic('error', 'CEG_INVALID_IDENTIFIER', path, 'Requirement names must be non-empty identifiers.'));
      continue;
    }
    if (seen.has(item)) {
      diagnostics.push(diagnostic('error', 'CEG_DUPLICATE_REQUIREMENT', path, `Duplicate requirement "${item}".`));
      continue;
    }
    seen.add(item);
    names.push(item);
  }
  return names;
}

function unknownKeys(
  value: Record<string, unknown>,
  allowed: readonly string[],
  path: string,
  diagnostics: CegDiagnostic[],
): void {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) {
      diagnostics.push(diagnostic('error', 'CEG_UNKNOWN_FIELD', path ? `${path}.${key}` : key, `Unknown field "${key}".`));
    }
  }
}

export function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map((part) => Number(part));
  if (!year || !month || !day) return false;
  // Date.UTC maps the years 0 to 99 to 1900 to 1999, so set the year directly.
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

// A date that a producer reads out of evidence text only counts when no digit touches it,
// so 10050-06-15 and 2026-01-011 give no date. Any decimal digit counts (Unicode category
// Nd, as in Arabic-Indic or fullwidth digits), and a digit outside the basic plane is one
// character of two UTF-16 units. The digits are listed here instead of read from \p{Nd},
// so the result does not depend on the Unicode tables of the running engine.
// The list is the Nd ranges of Unicode 17.0 (start and end of each range, 72 ranges,
// 770 characters), read from the Unicode Character Database file
// https://www.unicode.org/Public/17.0.0/ucd/UnicodeData.txt: every line whose General_Category
// (third field) is Nd, with the First/Last pairs of a range joined. The same ranges come
// from listing the code points that /^\p{Nd}$/u matches on Node 24.22.3 and Node 20.20.2,
// which both report Unicode 17.0.
const DECIMAL_DIGIT_RANGES: readonly number[] = [
  0x30, 0x39, 0x660, 0x669, 0x6f0, 0x6f9, 0x7c0, 0x7c9, 0x966, 0x96f, 0x9e6, 0x9ef, 0xa66, 0xa6f, 0xae6, 0xaef,
  0xb66, 0xb6f, 0xbe6, 0xbef, 0xc66, 0xc6f, 0xce6, 0xcef, 0xd66, 0xd6f, 0xde6, 0xdef, 0xe50, 0xe59, 0xed0, 0xed9,
  0xf20, 0xf29, 0x1040, 0x1049, 0x1090, 0x1099, 0x17e0, 0x17e9, 0x1810, 0x1819, 0x1946, 0x194f, 0x19d0, 0x19d9, 0x1a80, 0x1a89,
  0x1a90, 0x1a99, 0x1b50, 0x1b59, 0x1bb0, 0x1bb9, 0x1c40, 0x1c49, 0x1c50, 0x1c59, 0xa620, 0xa629, 0xa8d0, 0xa8d9, 0xa900, 0xa909,
  0xa9d0, 0xa9d9, 0xa9f0, 0xa9f9, 0xaa50, 0xaa59, 0xabf0, 0xabf9, 0xff10, 0xff19, 0x104a0, 0x104a9, 0x10d30, 0x10d39, 0x10d40, 0x10d49,
  0x11066, 0x1106f, 0x110f0, 0x110f9, 0x11136, 0x1113f, 0x111d0, 0x111d9, 0x112f0, 0x112f9, 0x11450, 0x11459, 0x114d0, 0x114d9, 0x11650, 0x11659,
  0x116c0, 0x116c9, 0x116d0, 0x116e3, 0x11730, 0x11739, 0x118e0, 0x118e9, 0x11950, 0x11959, 0x11bf0, 0x11bf9, 0x11c50, 0x11c59, 0x11d50, 0x11d59,
  0x11da0, 0x11da9, 0x11de0, 0x11de9, 0x11f50, 0x11f59, 0x16130, 0x16139, 0x16a60, 0x16a69, 0x16ac0, 0x16ac9, 0x16b50, 0x16b59, 0x16d70, 0x16d79,
  0x1ccf0, 0x1ccf9, 0x1d7ce, 0x1d7ff, 0x1e140, 0x1e149, 0x1e2f0, 0x1e2f9, 0x1e4f0, 0x1e4f9, 0x1e5f1, 0x1e5fa, 0x1e950, 0x1e959, 0x1fbf0, 0x1fbf9,
];

function isDecimalDigit(codePoint: number): boolean {
  let low = 0;
  let high = DECIMAL_DIGIT_RANGES.length / 2 - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (codePoint < DECIMAL_DIGIT_RANGES[middle * 2]) high = middle - 1;
    else if (codePoint > DECIMAL_DIGIT_RANGES[middle * 2 + 1]) low = middle + 1;
    else return true;
  }
  return false;
}

// True when the character that ends right before index is a decimal digit.
export function isDigitBefore(text: string, index: number): boolean {
  if (index <= 0 || index > text.length) return false;
  const last = text.charCodeAt(index - 1);
  const high = index >= 2 ? text.charCodeAt(index - 2) : 0;
  const pair = last >= 0xdc00 && last <= 0xdfff && high >= 0xd800 && high <= 0xdbff;
  return isDecimalDigit(pair ? (high - 0xd800) * 0x400 + (last - 0xdc00) + 0x10000 : last);
}

// True when the character that starts at index is a decimal digit.
export function isDigitAt(text: string, index: number): boolean {
  if (index < 0 || index >= text.length) return false;
  return isDecimalDigit(text.codePointAt(index) as number);
}

export function validIdentifier(value: string, max: number): boolean {
  return value.length > 0 && value.length <= max && !hasControl(value) && !/\s/u.test(value);
}

function validText(value: string, max: number): boolean {
  return value.length > 0 && value.length <= max && !hasControl(value);
}

function validLabel(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.length <= max && !hasControl(value);
}

function hasControl(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

function canonicalSelector(selector: CegEvidenceSelector): CegEvidenceSelector {
  if ('objectId' in selector) return { objectId: selector.objectId };
  if ('locator' in selector) return { locator: selector.locator };
  if ('source' in selector) {
    return selector.namespace === undefined
      ? { source: selector.source }
      : { source: selector.source, namespace: selector.namespace };
  }
  const meta: Record<string, string> = {};
  for (const key of sortedKeys(selector.meta)) meta[key] = selector.meta[key] ?? '';
  return { meta };
}

function compareRelations(left: CegRelationSource, right: CegRelationSource): number {
  return compareText(left.from, right.from) || compareText(left.type, right.type) || compareText(left.to, right.to);
}

function compareBindings(left: CegBindingSource, right: CegBindingSource): number {
  return compareText(left.concept, right.concept)
    || compareText(left.evidence, right.evidence)
    || compareText(left.requirements.join('\0'), right.requirements.join('\0'))
    || compareOptionalNumber(left.authority, right.authority)
    || compareBool(left.unauthorized === true, right.unauthorized === true)
    || compareText(left.validFrom ?? '', right.validFrom ?? '')
    || compareText(left.validUntil ?? '', right.validUntil ?? '')
    || compareText(left.provenance ?? '', right.provenance ?? '');
}

function compareOptionalNumber(left: number | undefined, right: number | undefined): number {
  if (left === undefined && right === undefined) return 0;
  if (left === undefined) return -1;
  if (right === undefined) return 1;
  return left - right;
}

function compareBool(left: boolean, right: boolean): number {
  return Number(left) - Number(right);
}

function sortedKeys(value: object): string[] {
  return Object.keys(value).sort(compareText);
}

function ownProp(record: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key) ? record[key] : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
