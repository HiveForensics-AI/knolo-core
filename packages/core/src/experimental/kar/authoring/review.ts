import type { EvidenceCatalog, EvidenceObject } from './catalog.js';
import { resolveEvidenceSelector } from './catalog.js';
import {
  diagnostic,
  sortDiagnostics,
  type CegDiagnostic,
} from './diagnostics.js';
import { cegNodeId, cegRelationId } from './ids.js';
import { lintCegSource } from './lint.js';
import {
  compareText,
  type CegEvidenceSelector,
  type CegSourceV1,
} from './model.js';

export type CegReview = {
  concepts: Array<{ name: string; label: string | null; nodeId: string }>;
  relations: Array<{
    from: string;
    type: string;
    to: string;
    relationId: string;
  }>;
  bindings: Array<{
    concept: string;
    evidence: string;
    evidenceId: string | null;
    excerpt: string | null;
    requirements: string[];
    authority: number | null;
    validFrom: string | null;
    validUntil: string | null;
  }>;
  diagnostics: CegDiagnostic[];
};

const REFLECT_APPLY = Reflect.apply;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const SYMBOL_TO_STRING_TAG = Symbol.toStringTag;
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
  const zeroArgProbes: Array<((...args: never[]) => unknown) | undefined> = [
    DATE_GET_TIME,
    REGEXP_SOURCE,
    ARRAY_BUFFER_BYTE_LENGTH,
    SHARED_ARRAY_BUFFER_BYTE_LENGTH,
    STRING_VALUE_OF,
    NUMBER_VALUE_OF,
    BOOLEAN_VALUE_OF,
    SYMBOL_VALUE_OF,
    BIGINT_VALUE_OF,
    WEAK_REF_DEREF,
  ];
  for (const probe of zeroArgProbes) {
    if (!probe) continue;
    try {
      REFLECT_APPLY(probe, value, []);
      return true;
    } catch {
      // not this built-in slot
    }
  }
  const argProbes: Array<[Function | undefined, unknown[]]> = [
    [MAP_HAS, [undefined]],
    [SET_HAS, [undefined]],
    [WEAK_MAP_HAS, [WEAK_PROBE]],
    [WEAK_SET_HAS, [WEAK_PROBE]],
    [PROMISE_THEN, [NOOP, NOOP]],
    [FINALIZATION_REGISTRY_UNREGISTER, [WEAK_PROBE]],
  ];
  for (const [probe, args] of argProbes) {
    if (!probe) continue;
    try {
      REFLECT_APPLY(probe, value, args);
      return true;
    } catch {
      // not this built-in slot
    }
  }
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  try {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (REFLECT_APPLY(OBJ_HAS_OWN, value, [SYMBOL_TO_STRING_TAG])) return false;
    if (hasBuiltinBrand(value)) return false;
    return REFLECT_APPLY(OBJ_TO_STRING, value, []) === '[object Object]';
  } catch {
    return false;
  }
}

function hasOwn(record: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function defineOwn<T>(target: Record<string, T>, key: string, value: T): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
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

function ownString(
  record: Record<string, unknown>,
  key: string
): string | null {
  const field = safeOwnField(record, key);
  return field.ok && typeof field.value === 'string' ? field.value : null;
}

function isSafeAuthority(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    !Object.is(value, -0)
  );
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

function invalidSourceReview(): CegReview {
  return {
    concepts: [],
    relations: [],
    bindings: [],
    diagnostics: [
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        '',
        'CEG Source is not a ceg-source-1 object.'
      ),
    ],
  };
}

export function reviewCegSource(
  source: CegSourceV1,
  catalog?: EvidenceCatalog
): CegReview {
  if (!isPlainRecord(source)) {
    return invalidSourceReview();
  }
  const formatField = safeOwnField(source, 'format');
  const rawConceptsField = safeOwnField(source, 'concepts');
  const rawEvidenceField = safeOwnField(source, 'evidence');
  const rawRelationsField = safeOwnField(source, 'relations');
  const rawBindingsField = safeOwnField(source, 'bindings');
  if (
    !formatField.ok ||
    !rawConceptsField.ok ||
    !rawEvidenceField.ok ||
    !rawRelationsField.ok ||
    !rawBindingsField.ok
  ) {
    return invalidSourceReview();
  }
  const format = formatField.value;
  const rawConcepts = rawConceptsField.value;
  const rawEvidence = rawEvidenceField.value;
  const rawRelations = rawRelationsField.value;
  const rawBindings = rawBindingsField.value;
  if (
    format !== 'ceg-source-1' ||
    !isPlainRecord(rawConcepts) ||
    !isPlainRecord(rawEvidence) ||
    !Array.isArray(rawRelations) ||
    !Array.isArray(rawBindings)
  ) {
    return invalidSourceReview();
  }

  const extraDiagnostics: CegDiagnostic[] = [];

  // Single-pass snapshots for concepts, evidence, relations, bindings, and requirements.
  const conceptsSnapshot = Object.create(null) as CegSourceV1['concepts'];
  const conceptLabels = new Map<string, string | null>();
  const nodeIds = new Map<string, string>();
  let conceptKeys: string[];
  try {
    conceptKeys = Object.keys(rawConcepts);
  } catch {
    return invalidSourceReview();
  }
  for (const name of conceptKeys) {
    let rawConcept: unknown;
    try {
      rawConcept = rawConcepts[name];
    } catch {
      extraDiagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          `concepts.${name}`,
          'Concept entry could not be read.'
        )
      );
      continue;
    }
    const label = isPlainRecord(rawConcept)
      ? ownString(rawConcept, 'label')
      : null;
    if (name.length === 0) {
      extraDiagnostics.push(
        diagnostic(
          'error',
          'CEG_INVALID_IDENTIFIER',
          'concepts',
          'Concept name must be a non-empty string.'
        )
      );
      conceptLabels.set(name, label);
      continue;
    }
    let nodeId: string;
    try {
      nodeId = cegNodeId(name);
    } catch {
      extraDiagnostics.push(
        diagnostic(
          'error',
          'CEG_INVALID_IDENTIFIER',
          `concepts.${name}`,
          'Concept name must be a valid UTF-16 string without NUL bytes.'
        )
      );
      conceptLabels.set(name, label);
      continue;
    }
    conceptLabels.set(name, label);
    defineOwn(conceptsSnapshot, name, label !== null ? { label } : {});
    nodeIds.set(name, nodeId);
  }

  const evidenceSnapshot = Object.create(null) as Record<
    string,
    CegEvidenceSelector
  >;
  let evidenceKeys: string[];
  try {
    evidenceKeys = Object.keys(rawEvidence);
  } catch {
    return invalidSourceReview();
  }
  for (const alias of evidenceKeys) {
    let rawSelector: unknown;
    try {
      rawSelector = rawEvidence[alias];
    } catch {
      extraDiagnostics.push(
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
        extraDiagnostics.push(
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
          extraDiagnostics.push(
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
      defineOwn(evidenceSnapshot, alias, cloned as CegEvidenceSelector);
    } else {
      defineOwn(evidenceSnapshot, alias, rawSelector as CegEvidenceSelector);
    }
  }

  const relationsSnapshot: unknown[] = [];
  let relLen: number;
  try {
    relLen = rawRelations.length;
  } catch {
    return invalidSourceReview();
  }
  for (let i = 0; i < relLen; i += 1) {
    try {
      if (rawRelations.length !== relLen) return invalidSourceReview();
      if (!hasOwn(rawRelations, i)) {
        relationsSnapshot.push(undefined);
      } else {
        const rel = rawRelations[i];
        if (rawRelations.length !== relLen) return invalidSourceReview();
        relationsSnapshot.push(
          isPlainRecord(rel) ? (snapshotPlainShallow(rel) ?? undefined) : rel
        );
      }
    } catch {
      relationsSnapshot.push(undefined);
    }
  }
  try {
    if (rawRelations.length !== relLen) return invalidSourceReview();
  } catch {
    return invalidSourceReview();
  }

  const bindingsSnapshot: unknown[] = [];
  let bindLen: number;
  try {
    bindLen = rawBindings.length;
  } catch {
    return invalidSourceReview();
  }
  for (let i = 0; i < bindLen; i += 1) {
    try {
      if (rawBindings.length !== bindLen) return invalidSourceReview();
      if (!hasOwn(rawBindings, i)) {
        bindingsSnapshot.push(undefined);
      } else {
        const rawBinding = rawBindings[i];
        if (rawBindings.length !== bindLen) return invalidSourceReview();
        if (!isPlainRecord(rawBinding)) {
          bindingsSnapshot.push(rawBinding);
        } else {
          const cloned = snapshotPlainShallow(rawBinding);
          if (!cloned) {
            bindingsSnapshot.push(undefined);
          } else {
            const rawBindingReqs = hasOwn(cloned, 'requirements')
              ? cloned.requirements
              : undefined;
            if (Array.isArray(rawBindingReqs)) {
              let reqLen: number;
              let mutated = false;
              const reqs: unknown[] = [];
              try {
                reqLen = rawBindingReqs.length;
                if (reqLen > 100_000 && !hasOwn(rawBindingReqs, 0)) {
                  reqs.push(undefined);
                } else {
                  for (let j = 0; j < reqLen; j += 1) {
                    if (rawBindingReqs.length !== reqLen) {
                      mutated = true;
                      break;
                    }
                    if (!hasOwn(rawBindingReqs, j)) {
                      reqs.push(undefined);
                    } else {
                      let item: unknown;
                      try {
                        item = rawBindingReqs[j];
                      } catch {
                        item = undefined;
                      }
                      if (rawBindingReqs.length !== reqLen) {
                        mutated = true;
                        break;
                      }
                      reqs.push(item);
                    }
                  }
                  if (!mutated && rawBindingReqs.length !== reqLen) {
                    mutated = true;
                  }
                }
              } catch {
                mutated = true;
              }
              defineOwn(cloned, 'requirements', mutated ? null : reqs);
            }
            bindingsSnapshot.push(cloned);
          }
        }
      }
    } catch {
      bindingsSnapshot.push(undefined);
    }
  }
  try {
    if (rawBindings.length !== bindLen) return invalidSourceReview();
  } catch {
    return invalidSourceReview();
  }

  let requirementsSnapshot: string[] | undefined;
  const rawRequirementsField = safeOwnField(source, 'requirements');
  if (!rawRequirementsField.ok) {
    extraDiagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        'requirements',
        'Source requirements must be an array of strings.'
      )
    );
    requirementsSnapshot = [];
  } else if (rawRequirementsField.value !== undefined) {
    const rawRequirements = rawRequirementsField.value;
    if (!Array.isArray(rawRequirements)) {
      extraDiagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'requirements',
          'Source requirements must be an array of strings.'
        )
      );
      requirementsSnapshot = [];
    } else {
      const reqs: string[] = [];
      let malformedReq = false;
      try {
        const reqLen = rawRequirements.length;
        for (let i = 0; i < reqLen; i += 1) {
          if (rawRequirements.length !== reqLen) {
            malformedReq = true;
            break;
          }
          if (!hasOwn(rawRequirements, i)) {
            malformedReq = true;
            continue;
          }
          let item: unknown;
          try {
            item = rawRequirements[i];
          } catch {
            malformedReq = true;
            continue;
          }
          if (rawRequirements.length !== reqLen) {
            malformedReq = true;
            break;
          }
          if (typeof item !== 'string') {
            malformedReq = true;
            continue;
          }
          reqs.push(item);
        }
        if (rawRequirements.length !== reqLen) malformedReq = true;
      } catch {
        malformedReq = true;
      }
      if (malformedReq) {
        extraDiagnostics.push(
          diagnostic(
            'error',
            'CEG_SOURCE_INVALID',
            'requirements',
            'Source requirements must be a dense array of strings.'
          )
        );
      }
      requirementsSnapshot = reqs;
    }
  }

  let validCatalog: EvidenceCatalog | undefined;
  if (catalog !== undefined) {
    const snapCatalog = snapshotCatalog(catalog);
    if (!snapCatalog) {
      extraDiagnostics.push(
        diagnostic(
          'error',
          'CEG_IMAGE_REJECTED',
          'catalog',
          'Evidence catalog is malformed.'
        )
      );
    } else {
      validCatalog = snapCatalog;
    }
  }

  const sanitizedSource: CegSourceV1 = {
    format: 'ceg-source-1',
    concepts: conceptsSnapshot,
    evidence: evidenceSnapshot,
    relations: relationsSnapshot as CegSourceV1['relations'],
    bindings: bindingsSnapshot as CegSourceV1['bindings'],
    requirements: requirementsSnapshot ?? [],
  };

  const lintDiagnostics = lintCegSource(
    sanitizedSource,
    validCatalog ? { catalog: validCatalog } : {}
  );

  const relations: CegReview['relations'] = [];
  for (let index = 0; index < relationsSnapshot.length; index += 1) {
    const relation = relationsSnapshot[index];
    if (!isPlainRecord(relation)) continue;
    const from = typeof relation.from === 'string' ? relation.from : '';
    const type = typeof relation.type === 'string' ? relation.type : '';
    const to = typeof relation.to === 'string' ? relation.to : '';
    let relationId = '';
    try {
      relationId = cegRelationId(
        nodeIds.get(from) ?? '',
        type,
        nodeIds.get(to) ?? ''
      );
    } catch {
      extraDiagnostics.push(
        diagnostic(
          'error',
          'CEG_INVALID_RELATION',
          `relations[${index}].type`,
          'Relation type must be a valid UTF-16 string without NUL bytes.'
        )
      );
    }
    relations.push({
      from,
      type,
      to,
      relationId,
    });
  }

  const diagnostics = sortDiagnostics([
    ...extraDiagnostics,
    ...lintDiagnostics,
  ]);

  const texts = new Map<string, { id: string; text: string }>();
  if (validCatalog) {
    for (const alias of Object.keys(evidenceSnapshot)) {
      const selector = evidenceSnapshot[alias];
      if (!isPlainRecord(selector)) continue;
      const resolved = resolveEvidenceSelector(
        selector,
        validCatalog,
        `evidence.${alias}`
      );
      if (resolved.ok)
        texts.set(alias, { id: resolved.id, text: resolved.text });
    }
  }

  return {
    concepts: [...conceptLabels.keys()].sort(compareText).map((name) => ({
      name,
      label: conceptLabels.get(name) ?? null,
      nodeId: nodeIds.get(name) ?? '',
    })),
    relations,
    bindings: bindingsSnapshot
      .filter((binding): binding is Record<string, unknown> =>
        isPlainRecord(binding)
      )
      .map((binding) => {
        const concept =
          typeof binding.concept === 'string' ? binding.concept : '';
        const evidence =
          typeof binding.evidence === 'string' ? binding.evidence : '';
        const resolved = texts.get(evidence);
        const rawReqs = Array.isArray(binding.requirements)
          ? binding.requirements
          : [];
        const requirements: string[] = [];
        for (let index = 0; index < rawReqs.length; index += 1) {
          if (hasOwn(rawReqs, index)) {
            const req = rawReqs[index];
            if (typeof req === 'string') requirements.push(req);
          }
        }
        const rawAuthority = hasOwn(binding, 'authority')
          ? binding.authority
          : undefined;
        const authority = isSafeAuthority(rawAuthority) ? rawAuthority : null;
        const validFrom =
          typeof binding.validFrom === 'string' ? binding.validFrom : null;
        const validUntil =
          typeof binding.validUntil === 'string' ? binding.validUntil : null;
        return {
          concept,
          evidence,
          evidenceId: resolved?.id ?? null,
          excerpt: resolved ? excerpt(resolved.text) : null,
          requirements,
          authority,
          validFrom,
          validUntil,
        };
      }),
    diagnostics,
  };
}

function safeArraySnapshot(value: unknown[]): unknown[] | null {
  let len: number;
  try {
    len = value.length;
  } catch {
    return null;
  }
  const out: unknown[] = [];
  for (let i = 0; i < len; i += 1) {
    try {
      if (value.length !== len) return null;
      if (!hasOwn(value, i)) continue;
      const item = value[i];
      if (value.length !== len) return null;
      out.push(item);
    } catch {
      continue;
    }
  }
  try {
    return value.length === len ? out : null;
  } catch {
    return null;
  }
}

export function renderCegReview(review: CegReview): string {
  if (!isPlainRecord(review)) {
    return 'CEG SOURCE REVIEW\ninvalid review';
  }
  const rawConceptsField = safeOwnField(review, 'concepts');
  const rawRelationsField = safeOwnField(review, 'relations');
  const rawBindingsField = safeOwnField(review, 'bindings');
  const rawDiagnosticsField = safeOwnField(review, 'diagnostics');
  if (
    !rawConceptsField.ok ||
    !rawRelationsField.ok ||
    !rawBindingsField.ok ||
    !rawDiagnosticsField.ok ||
    !Array.isArray(rawConceptsField.value) ||
    !Array.isArray(rawRelationsField.value) ||
    !Array.isArray(rawBindingsField.value) ||
    !Array.isArray(rawDiagnosticsField.value)
  ) {
    return 'CEG SOURCE REVIEW\ninvalid review';
  }

  const conceptsList = safeArraySnapshot(rawConceptsField.value);
  const relationsList = safeArraySnapshot(rawRelationsField.value);
  const bindingsList = safeArraySnapshot(rawBindingsField.value);
  const diagnosticsList = safeArraySnapshot(rawDiagnosticsField.value);
  if (!conceptsList || !relationsList || !bindingsList || !diagnosticsList) {
    return 'CEG SOURCE REVIEW\ninvalid review';
  }

  const lines = ['CEG SOURCE REVIEW', ''];
  lines.push('CONCEPTS');
  for (const concept of conceptsList) {
    if (!isPlainRecord(concept)) continue;
    const name = ownString(concept, 'name') ?? '';
    const label = ownString(concept, 'label');
    const nodeId = ownString(concept, 'nodeId') ?? '';
    lines.push(`${name}  ${label ?? '(no label)'}  ${nodeId}`);
  }
  lines.push('', 'RELATIONS');
  for (const relation of relationsList) {
    if (!isPlainRecord(relation)) continue;
    const from = ownString(relation, 'from') ?? '';
    const type = ownString(relation, 'type') ?? '';
    const to = ownString(relation, 'to') ?? '';
    lines.push(`${from}  ${type}  ${to}`);
  }
  lines.push('', 'BINDINGS');
  for (const binding of bindingsList) {
    if (!isPlainRecord(binding)) continue;
    const concept = ownString(binding, 'concept') ?? '';
    const evidence = ownString(binding, 'evidence') ?? '';
    const evidenceId = ownString(binding, 'evidenceId');
    const rawReqsField = safeOwnField(binding, 'requirements');
    const reqs: string[] = [];
    if (rawReqsField.ok && Array.isArray(rawReqsField.value)) {
      const reqItems = safeArraySnapshot(rawReqsField.value);
      if (reqItems) {
        for (const reqItem of reqItems) {
          if (typeof reqItem === 'string') reqs.push(reqItem);
        }
      }
    }
    const rawAuthField = safeOwnField(binding, 'authority');
    const authority =
      rawAuthField.ok && isSafeAuthority(rawAuthField.value)
        ? rawAuthField.value
        : null;
    const validFrom = ownString(binding, 'validFrom');
    const validUntil = ownString(binding, 'validUntil');
    const bindingExcerpt = ownString(binding, 'excerpt');
    lines.push(
      [
        concept,
        evidence,
        evidenceId ?? '(unresolved)',
        reqs.join(', ') || '(no requirements)',
        authority === null ? 'authority (none)' : `authority ${authority}`,
        validFrom || validUntil
          ? `${validFrom ?? ''}..${validUntil ?? ''}`
          : 'validity (none)',
        bindingExcerpt ?? '(no excerpt)',
      ].join('  |  ')
    );
  }
  const validDiagnostics: Array<{
    severity: string;
    code: string;
    path: string;
    message: string;
  }> = [];
  for (const item of diagnosticsList) {
    if (!isPlainRecord(item)) continue;
    validDiagnostics.push({
      severity: ownString(item, 'severity') ?? '',
      code: ownString(item, 'code') ?? '',
      path: ownString(item, 'path') ?? '',
      message: ownString(item, 'message') ?? '',
    });
  }
  if (validDiagnostics.length > 0) {
    lines.push('', 'DIAGNOSTICS');
    for (const item of validDiagnostics) {
      lines.push(
        `${item.severity}  ${item.code}  ${item.path}  ${item.message}`
      );
    }
  }
  return lines.join('\n');
}

const EXCERPT_LIMIT = 160;

function excerpt(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= EXCERPT_LIMIT) return flat;
  // Back up one unit when the cut would split a surrogate pair.
  const split =
    isHighSurrogate(flat.charCodeAt(EXCERPT_LIMIT - 1)) &&
    isLowSurrogate(flat.charCodeAt(EXCERPT_LIMIT));
  return flat.slice(0, split ? EXCERPT_LIMIT - 1 : EXCERPT_LIMIT);
}

function isHighSurrogate(unit: number): boolean {
  return unit >= 0xd800 && unit <= 0xdbff;
}

function isLowSurrogate(unit: number): boolean {
  return unit >= 0xdc00 && unit <= 0xdfff;
}
