import { CEG_SOURCE_VERSION, type CegLimits } from './constants.js';
import {
  diagnostic,
  hasErrors,
  isReservedObjectKey,
  sortDiagnostics,
  type CegDiagnostic,
} from './diagnostics.js';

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

const TOP_KEYS = [
  'format',
  'concepts',
  'evidence',
  'relations',
  'bindings',
  'requirements',
] as const;
const CONCEPT_KEYS = ['label', 'note'] as const;
const RELATION_KEYS = ['from', 'type', 'to'] as const;
const BINDING_KEYS = [
  'concept',
  'evidence',
  'requirements',
  'authority',
  'unauthorized',
  'validFrom',
  'validUntil',
  'provenance',
] as const;
const SELECTOR_KEYS = [
  'objectId',
  'source',
  'namespace',
  'locator',
  'meta',
] as const;

const OBJECT_TO_STRING = Object.prototype.toString;
const ERROR_IS_ERROR = (Error as { isError?: (value: unknown) => boolean })
  .isError;
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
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
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const FINALIZATION_REGISTRY_PROBE: object = {};
const PROMISE_THEN = Promise.prototype.then;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const NOOP = (): void => {};

export function interpretCegSource(
  value: unknown,
  limits: CegLimits
): InterpretedSource {
  const diagnostics: CegDiagnostic[] = [];
  if (!isRecord(value)) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          '',
          'CEG Source must be an object.'
        ),
      ],
    };
  }
  unknownKeys(value, TOP_KEYS, '', diagnostics);
  if (ownProp(value, 'format') !== CEG_SOURCE_VERSION) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        'format',
        'format must be ceg-source-1.'
      )
    );
  }
  const concepts = interpretConcepts(
    ownProp(value, 'concepts'),
    limits,
    diagnostics
  );
  const evidence = interpretEvidence(
    ownProp(value, 'evidence'),
    limits,
    diagnostics
  );
  const relations = interpretRelations(
    ownProp(value, 'relations'),
    limits,
    diagnostics
  );
  const bindings = interpretBindings(
    ownProp(value, 'bindings'),
    limits,
    diagnostics
  );
  const requirements = interpretNameList(
    ownProp(value, 'requirements'),
    'requirements',
    limits,
    diagnostics
  );
  if (
    hasErrors(diagnostics) ||
    !concepts ||
    !evidence ||
    !relations ||
    !bindings ||
    !requirements
  ) {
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
    if (isReservedObjectKey(name)) continue;
    const concept = ownProp(source.concepts as Record<string, unknown>, name);
    if (!isRecord(concept)) continue;
    const next: CegConcept = {};
    const label = ownProp(concept, 'label');
    if (label !== undefined) next.label = label as string;
    const note = ownProp(concept, 'note');
    if (note !== undefined) next.note = note as string;
    concepts[name] = next;
  }
  const evidence: CegSourceV1['evidence'] = {};
  for (const alias of sortedKeys(source.evidence)) {
    if (isReservedObjectKey(alias)) continue;
    const selector = ownProp(source.evidence as Record<string, unknown>, alias);
    if (isRecord(selector))
      evidence[alias] = canonicalSelector(selector as CegEvidenceSelector);
  }
  const relations = source.relations
    .map((relation) => ({
      from: ownProp(relation as Record<string, unknown>, 'from') as string,
      type: ownProp(relation as Record<string, unknown>, 'type') as string,
      to: ownProp(relation as Record<string, unknown>, 'to') as string,
    }))
    .sort(compareRelations);
  const bindings = source.bindings
    .map((binding) => {
      const raw = binding as Record<string, unknown>;
      const requirements = [...(ownProp(raw, 'requirements') as string[])].sort(
        compareText
      );
      const next: CegBindingSource = {
        concept: ownProp(raw, 'concept') as string,
        evidence: ownProp(raw, 'evidence') as string,
        requirements,
      };
      const authority = ownProp(raw, 'authority');
      if (authority !== undefined) next.authority = authority as number;
      const unauthorized = ownProp(raw, 'unauthorized');
      if (unauthorized !== undefined)
        next.unauthorized = unauthorized as boolean;
      const validFrom = ownProp(raw, 'validFrom');
      if (validFrom !== undefined) next.validFrom = validFrom as string;
      const validUntil = ownProp(raw, 'validUntil');
      if (validUntil !== undefined) next.validUntil = validUntil as string;
      const provenance = ownProp(raw, 'provenance');
      if (provenance !== undefined) next.provenance = provenance as string;
      return next;
    })
    .sort(compareBindings);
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
  diagnostics: CegDiagnostic[]
): Record<string, CegConcept> | null {
  if (value === undefined || value === null) return {};
  if (!isRecord(value)) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        'concepts',
        'concepts must be an object.'
      )
    );
    return null;
  }
  const names = Object.keys(value);
  if (names.length > limits.maxConcepts) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_LIMIT_EXCEEDED',
        'concepts',
        `concepts exceed ${limits.maxConcepts}.`
      )
    );
    return null;
  }
  const concepts: Record<string, CegConcept> = {};
  for (const name of names) {
    if (
      isReservedObjectKey(name) ||
      !validIdentifier(name, limits.maxIdentifierLength)
    ) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_INVALID_IDENTIFIER',
          `concepts.${name}`,
          'Concept name is empty, reserved, too long, or contains controls.'
        )
      );
      continue;
    }
    const raw = ownProp(value, name);
    if (raw === null) {
      concepts[name] = {};
      continue;
    }
    if (!isRecord(raw)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          `concepts.${name}`,
          'A concept must be an object.'
        )
      );
      continue;
    }
    unknownKeys(raw, CONCEPT_KEYS, `concepts.${name}`, diagnostics);
    const concept: CegConcept = {};
    const label = ownProp(raw, 'label');
    if (label !== undefined) {
      if (!validLabel(label, limits.maxLabelLength)) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_INVALID_IDENTIFIER',
            `concepts.${name}.label`,
            'Concept label is not a supported string.'
          )
        );
      } else concept.label = label;
    }
    const note = ownProp(raw, 'note');
    if (note !== undefined) {
      if (!validLabel(note, limits.maxLabelLength)) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_INVALID_IDENTIFIER',
            `concepts.${name}.note`,
            'Concept note is not a supported string.'
          )
        );
      } else concept.note = note;
    }
    concepts[name] = concept;
  }
  return concepts;
}

function interpretEvidence(
  value: unknown,
  limits: CegLimits,
  diagnostics: CegDiagnostic[]
): Record<string, CegEvidenceSelector> | null {
  if (value === undefined || value === null) return {};
  if (!isRecord(value)) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        'evidence',
        'evidence must be an object.'
      )
    );
    return null;
  }
  const aliases = Object.keys(value);
  if (aliases.length > limits.maxBindings) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_LIMIT_EXCEEDED',
        'evidence',
        `evidence aliases exceed ${limits.maxBindings}.`
      )
    );
    return null;
  }
  const evidence: Record<string, CegEvidenceSelector> = {};
  for (const alias of aliases) {
    if (
      isReservedObjectKey(alias) ||
      !validIdentifier(alias, limits.maxIdentifierLength)
    ) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_INVALID_IDENTIFIER',
          `evidence.${alias}`,
          'Evidence alias is empty, reserved, too long, or contains controls.'
        )
      );
      continue;
    }
    const selector = interpretSelector(
      ownProp(value, alias),
      `evidence.${alias}`,
      limits,
      diagnostics
    );
    if (selector) evidence[alias] = selector;
  }
  return evidence;
}

function interpretSelector(
  value: unknown,
  path: string,
  limits: CegLimits,
  diagnostics: CegDiagnostic[]
): CegEvidenceSelector | null {
  if (!isRecord(value)) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_EVIDENCE_SELECTOR',
        path,
        'An evidence selector must be an object.'
      )
    );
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
  const strategies = [hasObject, hasSource, hasLocator, hasMeta].filter(
    Boolean
  ).length;
  if (strategies !== 1) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_EVIDENCE_SELECTOR',
        path,
        'Use exactly one of objectId, source, locator, or meta.'
      )
    );
    return null;
  }
  if (namespace !== undefined && !hasSource) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_EVIDENCE_SELECTOR',
        `${path}.namespace`,
        'namespace is only valid together with source.'
      )
    );
    return null;
  }
  if (hasObject) {
    if (
      typeof objectId !== 'string' ||
      !validIdentifier(objectId, limits.maxIdentifierLength)
    ) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_EVIDENCE_SELECTOR',
          `${path}.objectId`,
          'objectId must be a non-empty identifier.'
        )
      );
      return null;
    }
    return { objectId };
  }
  if (hasSource) {
    if (
      typeof sourceVal !== 'string' ||
      !validText(sourceVal, limits.maxIdentifierLength)
    ) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_EVIDENCE_SELECTOR',
          `${path}.source`,
          'source must be a non-empty string without control characters.'
        )
      );
      return null;
    }
    const selector: CegEvidenceSelector = { source: sourceVal };
    if (namespace !== undefined) {
      if (
        typeof namespace !== 'string' ||
        !validIdentifier(namespace, limits.maxIdentifierLength)
      ) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_EVIDENCE_SELECTOR',
            `${path}.namespace`,
            'namespace must be a non-empty identifier.'
          )
        );
        return null;
      }
      selector.namespace = namespace;
    }
    return selector;
  }
  if (hasLocator) {
    if (
      typeof locator !== 'string' ||
      !validText(locator, limits.maxIdentifierLength)
    ) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_EVIDENCE_SELECTOR',
          `${path}.locator`,
          'locator must be a non-empty string without control characters.'
        )
      );
      return null;
    }
    return { locator };
  }
  if (!isRecord(metaVal)) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_EVIDENCE_SELECTOR',
        `${path}.meta`,
        'meta must be an object of strings.'
      )
    );
    return null;
  }
  const meta: Record<string, string> = {};
  const keys = Object.keys(metaVal);
  if (keys.length === 0) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_EVIDENCE_SELECTOR',
        `${path}.meta`,
        'meta selector must name at least one field.'
      )
    );
    return null;
  }
  for (const key of keys) {
    if (
      isReservedObjectKey(key) ||
      !validIdentifier(key, limits.maxIdentifierLength)
    ) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_INVALID_IDENTIFIER',
          `${path}.meta.${key}`,
          'Metadata key is not a supported identifier.'
        )
      );
      continue;
    }
    const field = ownProp(metaVal, key);
    if (
      typeof field !== 'string' ||
      field.length > limits.maxLabelLength ||
      hasControl(field)
    ) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_EVIDENCE_SELECTOR',
          `${path}.meta.${key}`,
          'Metadata values must be strings without control characters.'
        )
      );
      continue;
    }
    meta[key] = field;
  }
  return { meta };
}

function interpretRelations(
  value: unknown,
  limits: CegLimits,
  diagnostics: CegDiagnostic[]
): CegRelationSource[] | null {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        'relations',
        'relations must be an array.'
      )
    );
    return null;
  }
  const length = value.length;
  if (length > limits.maxRelations) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_LIMIT_EXCEEDED',
        'relations',
        `relations exceed ${limits.maxRelations}.`
      )
    );
    return null;
  }
  const relations: CegRelationSource[] = [];
  for (let index = 0; index < length; index += 1) {
    if (value.length !== length) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'relations',
          'relations length changed during validation.'
        )
      );
      return null;
    }
    const path = `relations[${index}]`;
    const item = hasOwn(value, index) ? value[index] : undefined;
    if (value.length !== length) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'relations',
          'relations length changed during validation.'
        )
      );
      return null;
    }
    if (!isRecord(item)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          path,
          'A relation must be an object.'
        )
      );
      continue;
    }
    unknownKeys(item, RELATION_KEYS, path, diagnostics);
    const from = ownProp(item, 'from');
    const type = ownProp(item, 'type');
    const to = ownProp(item, 'to');
    if (
      typeof from !== 'string' ||
      !validIdentifier(from, limits.maxIdentifierLength)
    ) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_DANGLING_RELATION',
          `${path}.from`,
          'Relation from must name a concept.'
        )
      );
    }
    if (
      typeof to !== 'string' ||
      !validIdentifier(to, limits.maxIdentifierLength)
    ) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_DANGLING_RELATION',
          `${path}.to`,
          'Relation to must name a concept.'
        )
      );
    }
    if (
      typeof type !== 'string' ||
      type.length === 0 ||
      type.length > limits.maxRelationNameLength ||
      hasControl(type) ||
      /\s/u.test(type)
    ) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_INVALID_RELATION',
          `${path}.type`,
          'Relation type must be a non-empty token without spaces.'
        )
      );
    }
    if (
      typeof from === 'string' &&
      typeof to === 'string' &&
      typeof type === 'string'
    ) {
      relations.push({ from, type, to });
    }
  }
  return relations;
}

function interpretBindings(
  value: unknown,
  limits: CegLimits,
  diagnostics: CegDiagnostic[]
): CegBindingSource[] | null {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        'bindings',
        'bindings must be an array.'
      )
    );
    return null;
  }
  const length = value.length;
  if (length > limits.maxBindings) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_LIMIT_EXCEEDED',
        'bindings',
        `bindings exceed ${limits.maxBindings}.`
      )
    );
    return null;
  }
  const bindings: CegBindingSource[] = [];
  for (let index = 0; index < length; index += 1) {
    if (value.length !== length) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'bindings',
          'bindings length changed during validation.'
        )
      );
      return null;
    }
    const path = `bindings[${index}]`;
    const item = hasOwn(value, index) ? value[index] : undefined;
    if (value.length !== length) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'bindings',
          'bindings length changed during validation.'
        )
      );
      return null;
    }
    if (!isRecord(item)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          path,
          'A binding must be an object.'
        )
      );
      continue;
    }
    unknownKeys(item, BINDING_KEYS, path, diagnostics);
    const concept = ownProp(item, 'concept');
    if (
      typeof concept !== 'string' ||
      !validIdentifier(concept, limits.maxIdentifierLength)
    ) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_UNKNOWN_CONCEPT',
          `${path}.concept`,
          'Binding concept must name a concept.'
        )
      );
      continue;
    }
    const evidence = ownProp(item, 'evidence');
    if (
      typeof evidence !== 'string' ||
      !validIdentifier(evidence, limits.maxIdentifierLength)
    ) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_UNKNOWN_EVIDENCE',
          `${path}.evidence`,
          'Binding evidence must name an evidence alias.'
        )
      );
      continue;
    }
    const reqInput = ownProp(item, 'requirements');
    const requirements = interpretNameList(
      reqInput ?? [],
      `${path}.requirements`,
      limits,
      diagnostics,
      limits.maxRequirementsPerBinding,
      `A binding exceeds ${limits.maxRequirementsPerBinding} requirements.`
    );
    if (!requirements) continue;
    const binding: CegBindingSource = { concept, evidence, requirements };
    const authority = ownProp(item, 'authority');
    if (authority !== undefined) {
      if (
        typeof authority !== 'number' ||
        !Number.isSafeInteger(authority) ||
        Object.is(authority, -0)
      ) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_INVALID_AUTHORITY',
            `${path}.authority`,
            'authority must be a safe integer.'
          )
        );
      } else binding.authority = authority;
    }
    const unauthorized = ownProp(item, 'unauthorized');
    if (unauthorized !== undefined) {
      if (typeof unauthorized !== 'boolean') {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_SOURCE_INVALID',
            `${path}.unauthorized`,
            'unauthorized must be boolean.'
          )
        );
      } else if (unauthorized) binding.unauthorized = true;
    }
    for (const field of ['validFrom', 'validUntil'] as const) {
      const dateVal = ownProp(item, field);
      if (dateVal === undefined) continue;
      if (typeof dateVal !== 'string' || !isRealDate(dateVal)) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_INVALID_VALIDITY',
            `${path}.${field}`,
            `${field} must be a real YYYY-MM-DD date.`
          )
        );
      } else binding[field] = dateVal;
    }
    if (
      binding.validFrom &&
      binding.validUntil &&
      binding.validFrom >= binding.validUntil
    ) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_INVALID_VALIDITY',
          path,
          'validFrom must be earlier than validUntil.'
        )
      );
    }
    const provenance = ownProp(item, 'provenance');
    if (provenance !== undefined) {
      if (
        typeof provenance !== 'string' ||
        !validLabel(provenance, limits.maxLabelLength)
      ) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_SOURCE_INVALID',
            `${path}.provenance`,
            'provenance must be a short string without control characters.'
          )
        );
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
  maxLength?: number,
  limitMessage?: string
): string[] | null {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        path,
        'Expected an array of strings.'
      )
    );
    return null;
  }
  const length = value.length;
  if (maxLength !== undefined && length > maxLength) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_LIMIT_EXCEEDED',
        path,
        limitMessage ?? `${path} exceeds ${maxLength}.`
      )
    );
    return null;
  }
  const names: string[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < length; index += 1) {
    if (value.length !== length) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          path,
          'Array length changed during validation.'
        )
      );
      return null;
    }
    if (!hasOwn(value, index)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_INVALID_IDENTIFIER',
          path,
          'Requirement names must be non-empty identifiers.'
        )
      );
      continue;
    }
    const item = value[index];
    if (value.length !== length) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          path,
          'Array length changed during validation.'
        )
      );
      return null;
    }
    if (
      typeof item !== 'string' ||
      !validIdentifier(item, limits.maxIdentifierLength)
    ) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_INVALID_IDENTIFIER',
          path,
          'Requirement names must be non-empty identifiers.'
        )
      );
      continue;
    }
    if (seen.has(item)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_DUPLICATE_REQUIREMENT',
          path,
          `Duplicate requirement "${item}".`
        )
      );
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
  diagnostics: CegDiagnostic[]
): void {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_UNKNOWN_FIELD',
          path ? `${path}.${key}` : key,
          `Unknown field "${key}".`
        )
      );
    }
  }
}

export function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map((part) => Number(part));
  if (!year || !month || !day) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function validIdentifier(value: string, max: number): boolean {
  return (
    value.length > 0 &&
    value.length <= max &&
    !hasControl(value) &&
    !/\s/u.test(value)
  );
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
  const raw = selector as Record<string, unknown>;
  if (hasOwn(raw, 'objectId'))
    return { objectId: ownProp(raw, 'objectId') as string };
  if (hasOwn(raw, 'locator'))
    return { locator: ownProp(raw, 'locator') as string };
  if (hasOwn(raw, 'source')) {
    const source = ownProp(raw, 'source') as string;
    const namespace = ownProp(raw, 'namespace');
    return namespace === undefined
      ? { source }
      : { source, namespace: namespace as string };
  }
  const meta: Record<string, string> = {};
  const metaVal = ownProp(raw, 'meta');
  if (isRecord(metaVal)) {
    for (const key of sortedKeys(metaVal)) {
      if (isReservedObjectKey(key)) continue;
      meta[key] = (ownProp(metaVal, key) as string | undefined) ?? '';
    }
  }
  return { meta };
}

function compareRelations(
  left: CegRelationSource,
  right: CegRelationSource
): number {
  return (
    compareText(left.from, right.from) ||
    compareText(left.type, right.type) ||
    compareText(left.to, right.to)
  );
}

function compareBindings(
  left: CegBindingSource,
  right: CegBindingSource
): number {
  return (
    compareText(left.concept, right.concept) ||
    compareText(left.evidence, right.evidence) ||
    compareText(left.requirements.join('\0'), right.requirements.join('\0')) ||
    compareOptionalNumber(left.authority, right.authority) ||
    compareBool(left.unauthorized === true, right.unauthorized === true) ||
    compareText(left.validFrom ?? '', right.validFrom ?? '') ||
    compareText(left.validUntil ?? '', right.validUntil ?? '') ||
    compareText(left.provenance ?? '', right.provenance ?? '')
  );
}

function compareOptionalNumber(
  left: number | undefined,
  right: number | undefined
): number {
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

function hasOwn(value: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function ownProp(record: Record<string, unknown>, key: string): unknown {
  return hasOwn(record, key) ? record[key] : undefined;
}

function hasInternalSlot(
  fn: (() => unknown) | undefined,
  value: unknown
): boolean {
  if (!fn) return false;
  try {
    fn.call(value);
    return true;
  } catch {
    return false;
  }
}

function isBuiltInExotic(value: object): boolean {
  if (ArrayBuffer.isView(value)) return true;
  if (TYPED_ARRAY_TAG) {
    try {
      if (TYPED_ARRAY_TAG.call(value) !== undefined) return true;
    } catch {
      /* not a TypedArray */
    }
  }
  if (hasInternalSlot(DATA_VIEW_BYTE_LENGTH, value)) return true;
  if (hasInternalSlot(ARRAY_BUFFER_BYTE_LENGTH, value)) return true;
  if (hasInternalSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value)) return true;
  if (hasInternalSlot(MAP_SIZE, value)) return true;
  if (hasInternalSlot(SET_SIZE, value)) return true;
  if (hasInternalSlot(DATE_VALUE_OF, value)) return true;
  if (hasInternalSlot(REGEXP_SOURCE, value)) return true;
  if (hasInternalSlot(NUMBER_VALUE_OF, value)) return true;
  if (hasInternalSlot(STRING_VALUE_OF, value)) return true;
  if (hasInternalSlot(BOOLEAN_VALUE_OF, value)) return true;
  if (hasInternalSlot(SYMBOL_VALUE_OF, value)) return true;
  if (hasInternalSlot(BIGINT_VALUE_OF, value)) return true;
  try {
    WEAK_MAP_HAS.call(value, value);
    return true;
  } catch {
    /* not a WeakMap */
  }
  try {
    WEAK_SET_HAS.call(value, value);
    return true;
  } catch {
    /* not a WeakSet */
  }
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return true;
  } catch {
    /* not a Promise */
  }
  if (WEAK_REF_DEREF) {
    try {
      WEAK_REF_DEREF.call(value);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, FINALIZATION_REGISTRY_PROBE);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  return false;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    return false;
  try {
    if (ERROR_IS_ERROR?.(value) || value instanceof Error) return false;
    if (hasOwn(value, Symbol.toStringTag)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') return false;
  } catch {
    return false;
  }
  return !isBuiltInExotic(value);
}
