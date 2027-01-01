import type { Plan } from '../types.js';
import { validatePlan } from '../plan.js';
import { FRONTIERS, type Frontier } from '../types.js';
import type { EvidenceCatalog, EvidenceObject } from './catalog.js';
import { resolveEvidenceSelector } from './catalog.js';
import {
  diagnostic,
  sortDiagnostics,
  type CegDiagnostic,
} from './diagnostics.js';
import { cegNodeId } from './ids.js';
import { compareText, type CegSourceV1 } from './model.js';

const MAX_PLAN_DEPTH = 32;

const OBJECT_PROTO = Object.prototype;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const OBJ_HAS_OWN = OBJECT_PROTO.hasOwnProperty;
const OBJ_TO_STRING = OBJECT_PROTO.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const ARRAY_BUFFER_IS_VIEW = ArrayBuffer.isView;
const REFLECT_APPLY = Reflect.apply;
const SYMBOL_TO_STRING_TAG = Symbol.toStringTag;
const ERROR_CTOR = Error;
const ERROR_IS_ERROR_CANDIDATE = (
  Error as { isError?: (value: unknown) => boolean }
).isError;
const ERROR_IS_ERROR =
  typeof ERROR_IS_ERROR_CANDIDATE === 'function'
    ? ERROR_IS_ERROR_CANDIDATE
    : undefined;
const DATE_GET_TIME = Date.prototype.getTime;
const MAP_SIZE_GETTER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  Map.prototype,
  'size'
)?.get;
const SET_SIZE_GETTER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  Set.prototype,
  'size'
)?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const REGEXP_SOURCE_GETTER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH_GETTER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER =
  typeof SharedArrayBuffer === 'function'
    ? OBJ_GET_OWN_PROPERTY_DESCRIPTOR(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

const BUILTIN_PROTOTYPES = new Set<object>([
  Error.prototype,
  Map.prototype,
  Set.prototype,
  WeakMap.prototype,
  WeakSet.prototype,
  Promise.prototype,
  Date.prototype,
  RegExp.prototype,
  ArrayBuffer.prototype,
  ...(typeof SharedArrayBuffer === 'function'
    ? [SharedArrayBuffer.prototype]
    : []),
  Boolean.prototype,
  Number.prototype,
  String.prototype,
  ...(typeof BigInt === 'function' ? [BigInt.prototype] : []),
  Symbol.prototype,
]);

const INTERNAL_SLOT_PROBES: ReadonlyArray<
  ((...args: never[]) => unknown) | undefined
> = [
  DATE_GET_TIME,
  MAP_SIZE_GETTER,
  SET_SIZE_GETTER,
  REGEXP_SOURCE_GETTER,
  ARRAY_BUFFER_BYTE_LENGTH_GETTER,
  SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER,
  BOOLEAN_VALUE_OF,
  NUMBER_VALUE_OF,
  STRING_VALUE_OF,
  BIGINT_VALUE_OF,
  SYMBOL_VALUE_OF,
];

function hasOwn(record: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(OBJ_HAS_OWN, record, [key]);
}

function defineOwn<T>(target: Record<string, T>, key: string, value: T): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

function hasBuiltinBrand(value: object): boolean {
  for (const probe of INTERNAL_SLOT_PROBES) {
    if (!probe) continue;
    try {
      REFLECT_APPLY(probe, value, []);
      return true;
    } catch {
      // not this built-in slot
    }
  }
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    // not a WeakMap
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    // not a WeakSet
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    // not a Promise
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {
      // not a WeakRef
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]);
      return true;
    } catch {
      // not a FinalizationRegistry
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  try {
    if (ARRAY_IS_ARRAY(value) || ARRAY_BUFFER_IS_VIEW(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== null && BUILTIN_PROTOTYPES.has(proto)) return false;
    if (proto !== OBJECT_PROTO && proto !== null) return false;
    if (REFLECT_APPLY(OBJ_HAS_OWN, value, [SYMBOL_TO_STRING_TAG])) {
      return false;
    }
    if (
      (ERROR_IS_ERROR !== undefined &&
        REFLECT_APPLY(ERROR_IS_ERROR, ERROR_CTOR, [value])) ||
      value instanceof ERROR_CTOR
    ) {
      return false;
    }
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

function safeOwnField(
  record: Record<string, unknown>,
  key: string
): { ok: true; value: unknown } | { ok: false } {
  try {
    if (!hasOwn(record, key)) return { ok: true, value: undefined };
    return { ok: true, value: record[key] };
  } catch {
    return { ok: false };
  }
}

function snapshotPlainShallow(
  record: Record<string, unknown>
): Record<string, unknown> | null {
  let keys: string[];
  try {
    keys = Object.keys(record);
  } catch {
    return null;
  }
  const out = Object.create(null) as Record<string, unknown>;
  for (const key of keys) {
    let value: unknown;
    try {
      value = record[key];
    } catch {
      return null;
    }
    defineOwn(out, key, value);
  }
  return out;
}

function snapshotStringArray(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  let len: number;
  try {
    len = value.length;
  } catch {
    return null;
  }
  const out: string[] = [];
  for (let index = 0; index < len; index += 1) {
    let item: unknown;
    try {
      if (value.length !== len) return null;
      if (!hasOwn(value, String(index))) return null;
      item = value[index];
      if (value.length !== len) return null;
    } catch {
      return null;
    }
    if (typeof item !== 'string') return null;
    out.push(item);
  }
  try {
    return value.length === len ? out : null;
  } catch {
    return null;
  }
}

function ownOptionalNumber(
  record: Record<string, unknown>,
  key: string
): { ok: true; value: string; raw: number | undefined } | { ok: false } {
  const field = safeOwnField(record, key);
  if (!field.ok) return { ok: false };
  const value = field.value;
  if (value === undefined) return { ok: true, value: '', raw: undefined };
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    Object.is(value, -0)
  ) {
    return { ok: false };
  }
  return { ok: true, value: String(value), raw: value };
}

function ownOptionalString(
  record: Record<string, unknown>,
  key: string
): { ok: true; value: string; raw: string | undefined } | { ok: false } {
  const field = safeOwnField(record, key);
  if (!field.ok) return { ok: false };
  const value = field.value;
  if (value === undefined) return { ok: true, value: '', raw: undefined };
  if (typeof value !== 'string') return { ok: false };
  return { ok: true, value, raw: value };
}

function snapshotCatalog(catalog: unknown): EvidenceCatalog | null {
  if (!isPlainRecord(catalog)) return null;
  const rawObjectsField = safeOwnField(catalog, 'objects');
  if (!rawObjectsField.ok || !Array.isArray(rawObjectsField.value)) return null;
  const rawObjects = rawObjectsField.value;
  let objLen: number;
  try {
    objLen = rawObjects.length;
  } catch {
    return null;
  }
  const objects: EvidenceObject[] = [];
  for (let i = 0; i < objLen; i += 1) {
    let raw: unknown;
    try {
      if (rawObjects.length !== objLen) return null;
      if (!hasOwn(rawObjects, i)) return null;
      raw = rawObjects[i];
      if (rawObjects.length !== objLen) return null;
    } catch {
      return null;
    }
    if (!isPlainRecord(raw)) return null;
    const idField = safeOwnField(raw, 'id');
    const textField = safeOwnField(raw, 'text');
    const kindField = safeOwnField(raw, 'kind');
    const sourceField = safeOwnField(raw, 'source');
    const namespaceField = safeOwnField(raw, 'namespace');
    const locatorField = safeOwnField(raw, 'locator');
    const rawMetaField = safeOwnField(raw, 'meta');
    if (
      !idField.ok ||
      !textField.ok ||
      !kindField.ok ||
      !sourceField.ok ||
      !namespaceField.ok ||
      !locatorField.ok ||
      !rawMetaField.ok
    ) {
      return null;
    }
    const id = idField.value;
    const text = textField.value;
    const kind = kindField.value;
    const source = sourceField.value;
    const namespace = namespaceField.value;
    const locator = locatorField.value;
    const rawMeta = rawMetaField.value;
    if (typeof id !== 'string' || typeof text !== 'string') return null;
    if (kind !== undefined && typeof kind !== 'string') return null;
    if (source !== undefined && typeof source !== 'string') return null;
    if (namespace !== undefined && typeof namespace !== 'string') return null;
    if (locator !== undefined && typeof locator !== 'string') return null;
    const meta = Object.create(null) as Record<string, string>;
    if (rawMeta !== undefined) {
      if (!isPlainRecord(rawMeta)) return null;
      let metaKeys: string[];
      try {
        metaKeys = Object.keys(rawMeta);
      } catch {
        return null;
      }
      for (const k of metaKeys) {
        let v: unknown;
        try {
          v = rawMeta[k];
        } catch {
          return null;
        }
        if (typeof v === 'string') defineOwn(meta, k, v);
      }
    }
    objects.push({
      id,
      kind: typeof kind === 'string' ? kind : '',
      ...(source !== undefined ? { source } : {}),
      ...(namespace !== undefined ? { namespace } : {}),
      ...(locator !== undefined ? { locator } : {}),
      meta,
      text,
    });
  }
  try {
    if (rawObjects.length !== objLen) return null;
  } catch {
    return null;
  }
  const stateRootField = safeOwnField(catalog, 'stateRoot');
  const objectRootField = safeOwnField(catalog, 'objectRoot');
  const commitDigestField = safeOwnField(catalog, 'commitDigest');
  const knowledgeRootField = safeOwnField(catalog, 'knowledgeRoot');
  if (
    !stateRootField.ok ||
    !objectRootField.ok ||
    !commitDigestField.ok ||
    !knowledgeRootField.ok
  ) {
    return null;
  }
  if (
    stateRootField.value !== undefined &&
    typeof stateRootField.value !== 'string'
  )
    return null;
  if (
    objectRootField.value !== undefined &&
    typeof objectRootField.value !== 'string'
  )
    return null;
  if (
    commitDigestField.value !== undefined &&
    typeof commitDigestField.value !== 'string'
  )
    return null;
  if (
    knowledgeRootField.value !== undefined &&
    typeof knowledgeRootField.value !== 'string'
  )
    return null;
  return {
    objects,
    stateRoot:
      typeof stateRootField.value === 'string' ? stateRootField.value : '',
    objectRoot:
      typeof objectRootField.value === 'string' ? objectRootField.value : '',
    commitDigest:
      typeof commitDigestField.value === 'string'
        ? commitDigestField.value
        : '',
    knowledgeRoot:
      typeof knowledgeRootField.value === 'string'
        ? knowledgeRootField.value
        : '',
  };
}

function snapshotPlanInput(
  value: unknown,
  active: Set<object>,
  depth: number
): { ok: true; value: unknown } | { ok: false } {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'number' && Object.is(value, -0)) return { ok: false };
    return { ok: true, value };
  }
  if (active.has(value) || depth > MAX_PLAN_DEPTH) return { ok: false };
  if (Array.isArray(value)) {
    active.add(value);
    let len: number;
    try {
      len = value.length;
    } catch {
      active.delete(value);
      return { ok: false };
    }
    const copy: unknown[] = [];
    try {
      for (let i = 0; i < len; i += 1) {
        let raw: unknown;
        try {
          if (value.length !== len) return { ok: false };
          if (!hasOwn(value, i)) return { ok: false };
          raw = value[i];
          if (value.length !== len) return { ok: false };
        } catch {
          return { ok: false };
        }
        const child = snapshotPlanInput(raw, active, depth + 1);
        if (!child.ok) return child;
        copy.push(child.value);
      }
      try {
        if (value.length !== len) return { ok: false };
      } catch {
        return { ok: false };
      }
    } finally {
      active.delete(value);
    }
    return { ok: true, value: copy };
  }
  if (!isPlainRecord(value)) return { ok: false };
  active.add(value);
  const copy = Object.create(null) as Record<string, unknown>;
  try {
    let keys: string[];
    try {
      keys = Object.keys(value);
    } catch {
      return { ok: false };
    }
    for (const key of keys) {
      let raw: unknown;
      try {
        raw = value[key];
      } catch {
        return { ok: false };
      }
      const child = snapshotPlanInput(raw, active, depth + 1);
      if (!child.ok) return child;
      defineOwn(copy, key, child.value);
    }
  } finally {
    active.delete(value);
  }
  return { ok: true, value: copy };
}

export function lintCegSource(
  source: CegSourceV1,
  options: { catalog?: EvidenceCatalog; plan?: unknown } = {}
): CegDiagnostic[] {
  if (!isPlainRecord(source)) {
    return [
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        '',
        'CEG Source is not a ceg-source-1 object.'
      ),
    ];
  }
  const formatField = safeOwnField(source, 'format');
  const rawConceptsField = safeOwnField(source, 'concepts');
  const rawEvidenceField = safeOwnField(source, 'evidence');
  const rawRelationsField = safeOwnField(source, 'relations');
  const rawBindingsField = safeOwnField(source, 'bindings');
  if (
    !formatField.ok ||
    formatField.value !== 'ceg-source-1' ||
    !rawConceptsField.ok ||
    !isPlainRecord(rawConceptsField.value) ||
    !rawEvidenceField.ok ||
    !isPlainRecord(rawEvidenceField.value) ||
    !rawRelationsField.ok ||
    !Array.isArray(rawRelationsField.value) ||
    !rawBindingsField.ok ||
    !Array.isArray(rawBindingsField.value)
  ) {
    return [
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        '',
        'CEG Source is not a ceg-source-1 object.'
      ),
    ];
  }
  const rawConcepts = rawConceptsField.value;
  const rawEvidence = rawEvidenceField.value;
  const rawRelations = rawRelationsField.value;
  const rawBindings = rawBindingsField.value;

  let conceptKeys: string[];
  let evidenceKeys: string[];
  try {
    conceptKeys = Object.keys(rawConcepts);
    evidenceKeys = Object.keys(rawEvidence);
  } catch {
    return [
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        '',
        'CEG Source is not a ceg-source-1 object.'
      ),
    ];
  }

  const diagnostics: CegDiagnostic[] = [];
  const concepts = new Set(conceptKeys);
  const conceptsRecord = Object.create(null) as CegSourceV1['concepts'];
  for (const name of conceptKeys) {
    defineOwn(conceptsRecord, name, {});
  }

  const evidenceAliases = new Set(evidenceKeys);
  const evidenceSnapshot = Object.create(null) as Record<string, unknown>;
  const unreadableEvidence = new Set<string>();
  for (const alias of evidenceKeys) {
    let rawSelector: unknown;
    try {
      rawSelector = rawEvidence[alias];
    } catch {
      unreadableEvidence.add(alias);
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          `evidence.${alias}`,
          'Evidence selector could not be read.'
        )
      );
      continue;
    }
    if (isPlainRecord(rawSelector)) {
      const cloned = snapshotPlainShallow(rawSelector);
      if (!cloned) {
        unreadableEvidence.add(alias);
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_SOURCE_INVALID',
            `evidence.${alias}`,
            'Evidence selector could not be read.'
          )
        );
        continue;
      }
      if (hasOwn(cloned, 'meta') && isPlainRecord(cloned.meta)) {
        const metaCopy = snapshotPlainShallow(cloned.meta);
        if (!metaCopy) {
          unreadableEvidence.add(alias);
          diagnostics.push(
            diagnostic(
              'error',
              'CEG_SOURCE_INVALID',
              `evidence.${alias}`,
              'Evidence selector metadata could not be read.'
            )
          );
          continue;
        }
        defineOwn(cloned, 'meta', metaCopy);
      }
      defineOwn(evidenceSnapshot, alias, cloned);
    } else {
      defineOwn(evidenceSnapshot, alias, rawSelector);
    }
  }

  const relationKey = new Set<string>();
  const validRelations: CegSourceV1['relations'] = [];
  let relLen: number;
  try {
    relLen = rawRelations.length;
  } catch {
    return [
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        '',
        'CEG Source is not a ceg-source-1 object.'
      ),
    ];
  }
  for (let index = 0; index < relLen; index += 1) {
    const path = `relations[${index}]`;
    let relation: unknown;
    try {
      if (rawRelations.length !== relLen) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_SOURCE_INVALID',
            'relations',
            'Relations array length changed during lint.'
          )
        );
        break;
      }
      relation = hasOwn(rawRelations, String(index))
        ? rawRelations[index]
        : undefined;
      if (rawRelations.length !== relLen) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_SOURCE_INVALID',
            'relations',
            'Relations array length changed during lint.'
          )
        );
        break;
      }
    } catch {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_INVALID_RELATION',
          path,
          'Relation is missing from, type, or to.'
        )
      );
      continue;
    }
    if (!isPlainRecord(relation)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_INVALID_RELATION',
          path,
          'Relation is missing from, type, or to.'
        )
      );
      continue;
    }
    const fromField = safeOwnField(relation, 'from');
    const typeField = safeOwnField(relation, 'type');
    const toField = safeOwnField(relation, 'to');
    if (
      !fromField.ok ||
      typeof fromField.value !== 'string' ||
      !typeField.ok ||
      typeof typeField.value !== 'string' ||
      !toField.ok ||
      typeof toField.value !== 'string'
    ) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_INVALID_RELATION',
          path,
          'Relation is missing from, type, or to.'
        )
      );
      continue;
    }
    const typedRelation: CegSourceV1['relations'][number] = {
      from: fromField.value,
      type: typeField.value,
      to: toField.value,
    };
    validRelations.push(typedRelation);
    if (!concepts.has(typedRelation.from)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_DANGLING_RELATION',
          `${path}.from`,
          `Unknown concept "${typedRelation.from}".`
        )
      );
    }
    if (!concepts.has(typedRelation.to)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_DANGLING_RELATION',
          `${path}.to`,
          `Unknown concept "${typedRelation.to}".`
        )
      );
    }
    const key = JSON.stringify([
      typedRelation.from,
      typedRelation.type,
      typedRelation.to,
    ]);
    if (relationKey.has(key)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_DUPLICATE_RELATION',
          path,
          `Duplicate relation ${typedRelation.from} ${typedRelation.type} ${typedRelation.to}.`
        )
      );
    }
    relationKey.add(key);
  }

  const bindingKey = new Set<string>();
  const evidenceConcepts = new Map<string, Set<string>>();
  const validBindings: CegSourceV1['bindings'] = [];
  let bindLen: number;
  try {
    bindLen = rawBindings.length;
  } catch {
    return [
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        '',
        'CEG Source is not a ceg-source-1 object.'
      ),
    ];
  }
  for (let index = 0; index < bindLen; index += 1) {
    const path = `bindings[${index}]`;
    let binding: unknown;
    try {
      if (rawBindings.length !== bindLen) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_SOURCE_INVALID',
            'bindings',
            'Bindings array length changed during lint.'
          )
        );
        break;
      }
      binding = hasOwn(rawBindings, String(index))
        ? rawBindings[index]
        : undefined;
      if (rawBindings.length !== bindLen) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_SOURCE_INVALID',
            'bindings',
            'Bindings array length changed during lint.'
          )
        );
        break;
      }
    } catch {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          path,
          'Binding is missing concept, evidence, or requirements.'
        )
      );
      continue;
    }
    if (!isPlainRecord(binding)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          path,
          'Binding is missing concept, evidence, or requirements.'
        )
      );
      continue;
    }
    const conceptField = safeOwnField(binding, 'concept');
    const evidenceField = safeOwnField(binding, 'evidence');
    const reqsField = safeOwnField(binding, 'requirements');
    const reqs = reqsField.ok ? snapshotStringArray(reqsField.value) : null;
    if (
      !conceptField.ok ||
      typeof conceptField.value !== 'string' ||
      !evidenceField.ok ||
      typeof evidenceField.value !== 'string' ||
      !reqs
    ) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          path,
          'Binding is missing concept, evidence, or requirements.'
        )
      );
      continue;
    }
    const authority = ownOptionalNumber(binding, 'authority');
    const validFrom = ownOptionalString(binding, 'validFrom');
    const validUntil = ownOptionalString(binding, 'validUntil');
    const provenance = ownOptionalString(binding, 'provenance');
    const unauthorizedField = safeOwnField(binding, 'unauthorized');
    if (
      !authority.ok ||
      !validFrom.ok ||
      !validUntil.ok ||
      !provenance.ok ||
      !unauthorizedField.ok ||
      (unauthorizedField.value !== undefined &&
        typeof unauthorizedField.value !== 'boolean')
    ) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          path,
          'Binding has invalid applicability metadata.'
        )
      );
      continue;
    }
    const rawUnauthorized = unauthorizedField.value;
    const typedBinding: CegSourceV1['bindings'][number] = {
      concept: conceptField.value,
      evidence: evidenceField.value,
      requirements: reqs,
      ...(authority.raw !== undefined ? { authority: authority.raw } : {}),
      ...(rawUnauthorized !== undefined
        ? { unauthorized: rawUnauthorized }
        : {}),
      ...(validFrom.raw !== undefined ? { validFrom: validFrom.raw } : {}),
      ...(validUntil.raw !== undefined ? { validUntil: validUntil.raw } : {}),
      ...(provenance.raw !== undefined ? { provenance: provenance.raw } : {}),
    };
    validBindings.push(typedBinding);
    if (!concepts.has(typedBinding.concept)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_UNKNOWN_CONCEPT',
          `${path}.concept`,
          `Unknown concept "${typedBinding.concept}".`
        )
      );
    }
    if (!evidenceAliases.has(typedBinding.evidence)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_UNKNOWN_EVIDENCE',
          `${path}.evidence`,
          `Unknown evidence alias "${typedBinding.evidence}".`
        )
      );
    }
    if (typedBinding.requirements.length === 0) {
      diagnostics.push(
        diagnostic(
          'warning',
          'CEG_BINDING_WITHOUT_REQUIREMENTS',
          path,
          'Binding has no requirements.'
        )
      );
    }
    const sortedRequirements = [...typedBinding.requirements].sort(compareText);
    const key = JSON.stringify([
      typedBinding.concept,
      typedBinding.evidence,
      sortedRequirements,
      authority.value,
      rawUnauthorized === true ? '1' : '0',
      validFrom.value,
      validUntil.value,
      provenance.value,
    ]);
    if (bindingKey.has(key)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_DUPLICATE_BINDING',
          path,
          'Duplicate binding for the same concept, evidence, and applicability.'
        )
      );
    }
    bindingKey.add(key);
    const used =
      evidenceConcepts.get(typedBinding.evidence) ?? new Set<string>();
    used.add(typedBinding.concept);
    evidenceConcepts.set(typedBinding.evidence, used);
  }

  const bound = new Set(validBindings.map((binding) => binding.concept));
  const incident = new Set<string>();
  for (const relation of validRelations) {
    incident.add(relation.from);
    incident.add(relation.to);
  }
  for (const name of [...concepts].sort(compareText)) {
    if (!incident.has(name) && !bound.has(name)) {
      diagnostics.push(
        diagnostic(
          'warning',
          'CEG_UNUSED_CONCEPT',
          `concepts.${name}`,
          `Concept "${name}" is unused.`
        )
      );
    } else if (!bound.has(name)) {
      diagnostics.push(
        diagnostic(
          'warning',
          'CEG_UNBOUND_CONCEPT',
          `concepts.${name}`,
          `Concept "${name}" has no evidence binding.`
        )
      );
    }
  }

  const usedRequirements = new Set(
    validBindings.flatMap((binding) => binding.requirements)
  );
  const validRequirements: string[] = [];
  const rawRequirementsField = safeOwnField(source, 'requirements');
  if (!rawRequirementsField.ok) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        'requirements',
        'Source requirements must be an array of strings.'
      )
    );
  } else if (rawRequirementsField.value !== undefined) {
    const rawRequirements = rawRequirementsField.value;
    if (!Array.isArray(rawRequirements)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'requirements',
          'Source requirements must be an array of strings.'
        )
      );
    } else {
      try {
        const reqLen = rawRequirements.length;
        for (let index = 0; index < reqLen; index += 1) {
          if (rawRequirements.length !== reqLen) {
            diagnostics.push(
              diagnostic(
                'error',
                'CEG_SOURCE_INVALID',
                'requirements',
                'Source requirements length changed during lint.'
              )
            );
            break;
          }
          let name: unknown;
          try {
            name = hasOwn(rawRequirements, String(index))
              ? rawRequirements[index]
              : undefined;
          } catch {
            diagnostics.push(
              diagnostic(
                'error',
                'CEG_SOURCE_INVALID',
                `requirements[${index}]`,
                'Requirement name must be a string.'
              )
            );
            continue;
          }
          if (rawRequirements.length !== reqLen) {
            diagnostics.push(
              diagnostic(
                'error',
                'CEG_SOURCE_INVALID',
                'requirements',
                'Source requirements length changed during lint.'
              )
            );
            break;
          }
          if (typeof name !== 'string') {
            diagnostics.push(
              diagnostic(
                'error',
                'CEG_SOURCE_INVALID',
                `requirements[${index}]`,
                'Requirement name must be a string.'
              )
            );
            continue;
          }
          validRequirements.push(name);
          if (!usedRequirements.has(name)) {
            diagnostics.push(
              diagnostic(
                'warning',
                'CEG_UNUSED_REQUIREMENT',
                `requirements`,
                `Requirement "${name}" is never bound.`
              )
            );
          }
        }
      } catch {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_SOURCE_INVALID',
            'requirements',
            'Source requirements must be an array of strings.'
          )
        );
      }
    }
  }

  for (const [alias, names] of evidenceConcepts) {
    if (names.size > 1) {
      diagnostics.push(
        diagnostic(
          'warning',
          'CEG_EVIDENCE_MANY_CONCEPTS',
          `evidence.${alias}`,
          `Evidence "${alias}" is bound to ${names.size} concepts.`
        )
      );
    }
  }

  const validSource: CegSourceV1 = {
    format: 'ceg-source-1',
    concepts: conceptsRecord,
    evidence: evidenceSnapshot as CegSourceV1['evidence'],
    relations: validRelations,
    bindings: validBindings,
    requirements: validRequirements,
  };
  if (hasCycle(validSource)) {
    diagnostics.push(
      diagnostic(
        'info',
        'CEG_CYCLE_PRESENT',
        'relations',
        'The relation graph contains a cycle. Cycles are allowed.'
      )
    );
  }
  const components = componentCount(validSource);
  if (components > 1) {
    diagnostics.push(
      diagnostic(
        'warning',
        'CEG_UNREACHABLE_COMPONENT',
        'concepts',
        `The graph has ${components} weakly connected components.`
      )
    );
  }

  if (options !== undefined) {
    if (!isPlainRecord(options)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'options',
          'Lint options must be an object.'
        )
      );
    } else {
      const catalogField = safeOwnField(options, 'catalog');
      if (!catalogField.ok) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_SOURCE_INVALID',
            'catalog',
            'Evidence catalog must be an object with an objects array.'
          )
        );
      } else if (catalogField.value !== undefined) {
        const safeCatalog = snapshotCatalog(catalogField.value);
        if (!safeCatalog) {
          diagnostics.push(
            diagnostic(
              'error',
              'CEG_SOURCE_INVALID',
              'catalog',
              'Evidence catalog must be an object with an objects array.'
            )
          );
        } else {
          for (const alias of [...evidenceKeys].sort(compareText)) {
            if (unreadableEvidence.has(alias)) continue;
            const selector = evidenceSnapshot[alias];
            const resolved = resolveEvidenceSelector(
              selector as CegSourceV1['evidence'][string],
              safeCatalog,
              `evidence.${alias}`
            );
            if (!resolved.ok) diagnostics.push(resolved.diagnostic);
          }
        }
      }
      const planField = safeOwnField(options, 'plan');
      if (!planField.ok) {
        diagnostics.push(
          diagnostic(
            'warning',
            'CEG_PLAN_INVALID',
            'plan',
            'The supplied plan is not a valid KAR plan. Readiness was not checked.'
          )
        );
      } else if (planField.value !== undefined) {
        lintPlan(validSource, planField.value, diagnostics);
      }
    }
  }
  return sortDiagnostics(diagnostics);
}

function lintPlan(
  source: CegSourceV1,
  planInput: unknown,
  diagnostics: CegDiagnostic[]
): void {
  const planSnap = isPlainRecord(planInput)
    ? snapshotPlanInput(planInput, new Set(), 0)
    : { ok: false as const };
  if (!planSnap.ok || !isPlainRecord(planSnap.value)) {
    diagnostics.push(
      diagnostic(
        'warning',
        'CEG_PLAN_INVALID',
        'plan',
        'The supplied plan is not a valid KAR plan. Readiness was not checked.'
      )
    );
    return;
  }
  const plan = validatePlan(planSnap.value);
  if (!plan) {
    diagnostics.push(
      diagnostic(
        'warning',
        'CEG_PLAN_INVALID',
        'plan',
        'The supplied plan is not a valid KAR plan. Readiness was not checked.'
      )
    );
    return;
  }
  const rawFrontierMap = planSnap.value.frontierMap as Record<string, Frontier>;
  const safeFrontierMap = Object.create(null) as Record<string, Frontier>;
  for (const key of Object.keys(rawFrontierMap)) {
    defineOwn(safeFrontierMap, key, rawFrontierMap[key]);
  }
  const safePlan: Plan = { ...plan, frontierMap: safeFrontierMap };

  const symbols = new Set(source.relations.map((relation) => relation.type));
  for (const symbol of [...symbols].sort(compareText)) {
    if (!hasOwn(safePlan.frontierMap, symbol)) {
      diagnostics.push(
        diagnostic(
          'warning',
          'CEG_PLAN_UNMAPPED_RELATION',
          `relations.${symbol}`,
          `Relation "${symbol}" is not mapped by the plan.`
        )
      );
    }
  }
  const byFrontier = new Map<Frontier, number>();
  for (const frontier of FRONTIERS) byFrontier.set(frontier, 0);
  for (const [symbol, frontier] of Object.entries(safePlan.frontierMap)) {
    const count = source.relations.filter(
      (relation) => relation.type === symbol
    ).length;
    byFrontier.set(frontier, (byFrontier.get(frontier) ?? 0) + count);
  }
  for (const frontier of FRONTIERS) {
    if ((byFrontier.get(frontier) ?? 0) > 0) continue;
    const mapped = Object.values(safePlan.frontierMap).includes(frontier);
    if (!mapped) continue;
    diagnostics.push(
      diagnostic(
        'warning',
        emptyFrontierCode(frontier),
        `plan.${frontier}`,
        emptyFrontierMessage(frontier)
      )
    );
  }
  for (const frontier of FRONTIERS) {
    for (const requirement of safePlan.requirements[frontier]) {
      const present = source.bindings.some((binding) =>
        binding.requirements.includes(requirement)
      );
      if (!present) {
        diagnostics.push(
          diagnostic(
            'warning',
            'CEG_PLAN_REQUIREMENT_UNBOUND',
            `plan.${frontier}.${requirement}`,
            `Requirement "${requirement}" is not carried by any binding.`
          )
        );
      }
    }
  }
  void (safePlan satisfies Plan);
}

function emptyFrontierCode(frontier: Frontier): string {
  if (frontier === 'F_O') return 'CEG_PLAN_EMPTY_OPPOSITION';
  if (frontier === 'F_Q') return 'CEG_PLAN_EMPTY_QUALIFICATION';
  return 'CEG_PLAN_EMPTY_FRONTIER';
}

function emptyFrontierMessage(frontier: Frontier): string {
  if (frontier === 'F_O')
    return 'The plan maps opposition, and the graph has no relation of that type.';
  if (frontier === 'F_Q')
    return 'The plan maps qualification, and the graph has no relation of that type.';
  return `The plan maps ${frontier}, and the graph has no relation of that type.`;
}

function hasCycle(source: CegSourceV1): boolean {
  const outgoing = new Map<string, string[]>();
  for (const name of Object.keys(source.concepts)) outgoing.set(name, []);
  for (const relation of source.relations) {
    if (relation.from === relation.to) return true;
    outgoing.get(relation.from)?.push(relation.to);
  }
  const color = new Map<string, 0 | 1 | 2>();
  for (const start of outgoing.keys()) {
    if ((color.get(start) ?? 0) !== 0) continue;
    const stack: { name: string; next: number }[] = [{ name: start, next: 0 }];
    color.set(start, 1);
    while (stack.length > 0) {
      const frame = stack[stack.length - 1];
      if (!frame) break;
      const edges = outgoing.get(frame.name) ?? [];
      if (frame.next >= edges.length) {
        color.set(frame.name, 2);
        stack.pop();
        continue;
      }
      const next = edges[frame.next] ?? '';
      frame.next += 1;
      const state = color.get(next) ?? 0;
      if (state === 1) return true;
      if (state === 0) {
        color.set(next, 1);
        stack.push({ name: next, next: 0 });
      }
    }
  }
  return false;
}

function componentCount(source: CegSourceV1): number {
  const names = Object.keys(source.concepts);
  if (names.length === 0) return 0;
  const index = new Map(names.map((name, position) => [name, position]));
  const parent = names.map((_, position) => position);
  const find = (value: number): number => {
    let cursor = value;
    while (parent[cursor] !== cursor) {
      parent[cursor] = parent[parent[cursor] ?? cursor] ?? cursor;
      cursor = parent[cursor] ?? cursor;
    }
    return cursor;
  };
  const unite = (left: string, right: string) => {
    const a = index.get(left);
    const b = index.get(right);
    if (a === undefined || b === undefined) return;
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };
  for (const relation of source.relations) unite(relation.from, relation.to);
  const roots = new Set<number>();
  names.forEach((_, position) => roots.add(find(position)));
  return roots.size;
}

export function conceptNodeIds(source: CegSourceV1): Record<string, string> {
  const ids: Record<string, string> = {};
  if (!isPlainRecord(source)) return ids;
  const conceptsField = safeOwnField(source, 'concepts');
  if (!conceptsField.ok || !isPlainRecord(conceptsField.value)) return ids;
  let keys: string[];
  try {
    keys = Object.keys(conceptsField.value);
  } catch {
    return ids;
  }
  for (const name of keys.sort(compareText)) {
    if (name.length === 0) continue;
    defineOwn(ids, name, cegNodeId(name));
  }
  return ids;
}
