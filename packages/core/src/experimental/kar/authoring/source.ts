import { canonicalize } from '../canonicalize.js';
import { CEG_SOURCE_VERSION } from './constants.js';
import {
  diagnostic,
  hasErrors,
  isReservedObjectKey,
  sortDiagnostics,
  type CegDiagnostic,
} from './diagnostics.js';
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

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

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
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const DATA_VIEW_BUFFER = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'buffer'
)?.get;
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
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  if (value instanceof Error) return true;
  try {
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  try {
    REFLECT_APPLY(DATE_GET_TIME, value, []);
    return true;
  } catch {
    /* not Date */
  }
  try {
    REFLECT_APPLY(MAP_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Map */
  }
  try {
    REFLECT_APPLY(SET_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Set */
  }
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    /* not Promise */
  }
  if (REGEXP_SOURCE) {
    try {
      REFLECT_APPLY(REGEXP_SOURCE, value, []);
      return true;
    } catch {
      /* not RegExp */
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined)
        return true;
    } catch {
      /* not TypedArray */
    }
  }
  if (DATA_VIEW_BUFFER) {
    try {
      REFLECT_APPLY(DATA_VIEW_BUFFER, value, []);
      return true;
    } catch {
      /* not DataView */
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  for (const fn of [
    STRING_VALUE_OF,
    NUMBER_VALUE_OF,
    BOOLEAN_VALUE_OF,
    SYMBOL_VALUE_OF,
    ...(BIGINT_VALUE_OF ? [BIGINT_VALUE_OF] : []),
  ]) {
    try {
      REFLECT_APPLY(fn, value, []);
      return true;
    } catch {
      /* not boxed primitive */
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function readOwnField(record: Record<string, unknown>, key: string): unknown {
  return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
}

function readDenseArraySafe(
  value: unknown
): { ok: true; items: unknown[] } | { ok: false } {
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(value);
  } catch {
    return { ok: false };
  }
  if (!isArr) return { ok: false };
  try {
    const arr = value as unknown[];
    const len = arr.length;
    if (
      typeof len !== 'number' ||
      !Number.isSafeInteger(len) ||
      len < 0 ||
      Object.is(len, -0)
    ) {
      return { ok: false };
    }
    if (Object.keys(arr).length < len) return { ok: false };
    const items: unknown[] = [];
    for (let i = 0; i < len; i += 1) {
      if (!REFLECT_APPLY(HAS_OWN, arr, [i])) return { ok: false };
      items.push(arr[i]);
      if (arr.length !== len) return { ok: false };
    }
    return { ok: true, items };
  } catch {
    return { ok: false };
  }
}

function cloneSelector(selector: CegEvidenceSelector): CegEvidenceSelector {
  if (!isPlainRecord(selector)) {
    throw new TypeError('CEG evidence selector must be a plain object.');
  }
  const rawMeta = readOwnField(selector, 'meta');
  if (rawMeta !== undefined) {
    if (!isPlainRecord(rawMeta)) {
      throw new TypeError('CEG evidence selector meta must be a plain object.');
    }
    const meta: Record<string, string> = {};
    for (const key of Object.keys(rawMeta)) {
      Object.defineProperty(meta, key, {
        value: readOwnField(rawMeta, key),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return { meta };
  }
  const copy: Record<string, unknown> = {};
  for (const key of Object.keys(selector)) {
    Object.defineProperty(copy, key, {
      value: readOwnField(selector, key),
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return copy as CegEvidenceSelector;
}

/** Immutable authoring builder. Method order does not affect canonical output. */
export class CegSourceBuilder {
  private constructor(private readonly draft: Draft) {}

  static empty(): CegSourceBuilder {
    return new CegSourceBuilder({
      concepts: [],
      evidence: [],
      relations: [],
      bindings: [],
      requirements: [],
    });
  }

  concept(name: string, fields: CegConcept = {}): CegSourceBuilder {
    if (!isPlainRecord(fields)) {
      throw new TypeError('CEG concept fields must be a plain object.');
    }
    const concept: CegConcept = {};
    const label = readOwnField(fields, 'label');
    const note = readOwnField(fields, 'note');
    if (label !== undefined) concept.label = label as string;
    if (note !== undefined) concept.note = note as string;
    return new CegSourceBuilder({
      ...this.draft,
      concepts: [...this.draft.concepts, { name, concept }],
    });
  }

  evidence(alias: string, selector: CegEvidenceSelector): CegSourceBuilder {
    return new CegSourceBuilder({
      ...this.draft,
      evidence: [
        ...this.draft.evidence,
        { alias, selector: cloneSelector(selector) },
      ],
    });
  }

  relation(from: string, type: string, to: string): CegSourceBuilder {
    return new CegSourceBuilder({
      ...this.draft,
      relations: [...this.draft.relations, { from, type, to }],
    });
  }

  bind(
    concept: string,
    binding: {
      evidence: string;
      evidenceId?: string;
      requirements?: string[];
      authority?: number;
      unauthorized?: boolean;
      validFrom?: string;
      validUntil?: string;
      provenance?: string;
    }
  ): CegSourceBuilder {
    if (!isPlainRecord(binding)) {
      throw new TypeError('CEG binding must be a plain object.');
    }
    const rawReqs = readOwnField(binding, 'requirements');
    let requirements: string[] = [];
    if (rawReqs !== undefined) {
      const denseReqs = readDenseArraySafe(rawReqs);
      if (!denseReqs.ok) {
        throw new TypeError('CEG binding requirements must be a dense array.');
      }
      requirements = denseReqs.items as string[];
    }
    const next: CegBindingSource = {
      concept,
      evidence: readOwnField(binding, 'evidence') as string,
      requirements,
    };
    const authority = readOwnField(binding, 'authority');
    const unauthorized = readOwnField(binding, 'unauthorized');
    const validFrom = readOwnField(binding, 'validFrom');
    const validUntil = readOwnField(binding, 'validUntil');
    const provenance = readOwnField(binding, 'provenance');
    if (authority !== undefined) next.authority = authority as number;
    if (unauthorized === true) next.unauthorized = true;
    if (validFrom !== undefined) next.validFrom = validFrom as string;
    if (validUntil !== undefined) next.validUntil = validUntil as string;
    if (provenance !== undefined) next.provenance = provenance as string;
    return new CegSourceBuilder({
      ...this.draft,
      bindings: [...this.draft.bindings, next],
    });
  }

  requirement(name: string): CegSourceBuilder {
    return new CegSourceBuilder({
      ...this.draft,
      requirements: [...this.draft.requirements, name],
    });
  }

  buildFrom(base: CegSourceV1): {
    source: CegSourceV1;
    diagnostics: CegDiagnostic[];
  } {
    const built = this.build();
    const diagnostics = [...built.diagnostics];
    const concepts = { ...base.concepts };
    for (const [name, concept] of Object.entries(built.source.concepts)) {
      if (Object.prototype.hasOwnProperty.call(concepts, name)) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_DUPLICATE_CONCEPT',
            `concepts.${name}`,
            `Duplicate concept "${name}".`
          )
        );
        continue;
      }
      concepts[name] = concept;
    }
    const evidence = { ...base.evidence };
    for (const [alias, selector] of Object.entries(built.source.evidence)) {
      if (Object.prototype.hasOwnProperty.call(evidence, alias)) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_DUPLICATE_EVIDENCE',
            `evidence.${alias}`,
            `Duplicate evidence alias "${alias}".`
          )
        );
        continue;
      }
      evidence[alias] = selector;
    }
    if (hasErrors(diagnostics))
      return { source: base, diagnostics: sortDiagnostics(diagnostics) };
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
          diagnostic(
            'error',
            'CEG_INVALID_IDENTIFIER',
            `concepts.${entry.name}`,
            `Reserved concept identifier "${entry.name}".`
          )
        );
        continue;
      }
      if (Object.prototype.hasOwnProperty.call(concepts, entry.name)) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_DUPLICATE_CONCEPT',
            `concepts.${entry.name}`,
            `Duplicate concept "${entry.name}".`
          )
        );
        continue;
      }
      concepts[entry.name] = entry.concept;
    }
    const evidence: CegSourceV1['evidence'] = {};
    for (const entry of this.draft.evidence) {
      if (isReservedObjectKey(entry.alias)) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_INVALID_IDENTIFIER',
            `evidence.${entry.alias}`,
            `Reserved evidence alias "${entry.alias}".`
          )
        );
        continue;
      }
      if (Object.prototype.hasOwnProperty.call(evidence, entry.alias)) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_DUPLICATE_EVIDENCE',
            `evidence.${entry.alias}`,
            `Duplicate evidence alias "${entry.alias}".`
          )
        );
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

export function addCegConcept(
  source: CegSourceV1,
  name: string,
  fields: CegConcept = {}
): { source: CegSourceV1; diagnostics: CegDiagnostic[] } {
  return createCegSource().concept(name, fields).buildFrom(source);
}

export function addCegEvidence(
  source: CegSourceV1,
  alias: string,
  selector: CegEvidenceSelector
): { source: CegSourceV1; diagnostics: CegDiagnostic[] } {
  if (isReservedObjectKey(alias)) {
    return {
      source,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_INVALID_IDENTIFIER',
          `evidence.${alias}`,
          `Reserved evidence alias "${alias}".`
        ),
      ],
    };
  }
  if (Object.prototype.hasOwnProperty.call(source.evidence, alias)) {
    return {
      source,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_DUPLICATE_EVIDENCE',
          `evidence.${alias}`,
          `Duplicate evidence alias "${alias}".`
        ),
      ],
    };
  }
  return {
    source: canonicalCegSource({
      ...source,
      evidence: { ...source.evidence, [alias]: cloneSelector(selector) },
    }),
    diagnostics: [],
  };
}

export function addCegRelation(
  source: CegSourceV1,
  from: string,
  type: string,
  to: string
): { source: CegSourceV1; diagnostics: CegDiagnostic[] } {
  return {
    source: canonicalCegSource({
      ...source,
      relations: [...source.relations, { from, type, to }],
    }),
    diagnostics: [],
  };
}

export function addCegBinding(
  source: CegSourceV1,
  binding: CegBindingSource
): { source: CegSourceV1; diagnostics: CegDiagnostic[] } {
  return {
    source: canonicalCegSource({
      ...source,
      bindings: [...source.bindings, binding],
    }),
    diagnostics: [],
  };
}

export function mergeCegSources(
  parts: Array<CegSourceV1 | CegSourceFragment>
): { source: CegSourceV1; diagnostics: CegDiagnostic[] } {
  let source: CegSourceV1 = {
    format: CEG_SOURCE_VERSION,
    concepts: {},
    evidence: {},
    relations: [],
    bindings: [],
    requirements: [],
  };
  const diagnostics: CegDiagnostic[] = [];
  const denseParts = readDenseArraySafe(parts);
  if (!denseParts.ok) {
    return {
      source: canonicalCegSource(source),
      diagnostics: [
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'parts',
          'CEG source parts must be a dense array.'
        ),
      ],
    };
  }
  for (let partIndex = 0; partIndex < denseParts.items.length; partIndex += 1) {
    const part = denseParts.items[partIndex];
    if (!isPlainRecord(part)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          `parts[${partIndex}]`,
          'Each CEG source part must be a plain object.'
        )
      );
      continue;
    }
    let rawConcepts: unknown;
    let rawEvidence: unknown;
    let rawRelations: unknown;
    let rawBindings: unknown;
    let rawRequirements: unknown;
    try {
      rawConcepts = readOwnField(part, 'concepts');
      rawEvidence = readOwnField(part, 'evidence');
      rawRelations = readOwnField(part, 'relations');
      rawBindings = readOwnField(part, 'bindings');
      rawRequirements = readOwnField(part, 'requirements');
    } catch {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          `parts[${partIndex}]`,
          'CEG source part properties could not be read.'
        )
      );
      continue;
    }
    if (rawConcepts !== undefined) {
      if (!isPlainRecord(rawConcepts)) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_SOURCE_INVALID',
            `parts[${partIndex}].concepts`,
            'concepts must be a plain object.'
          )
        );
      } else {
        try {
          for (const name of Object.keys(rawConcepts).sort(compareText)) {
            if (isReservedObjectKey(name)) {
              diagnostics.push(
                diagnostic(
                  'error',
                  'CEG_INVALID_IDENTIFIER',
                  `concepts.${name}`,
                  `Reserved concept identifier "${name}".`
                )
              );
              continue;
            }
            if (REFLECT_APPLY(HAS_OWN, source.concepts, [name])) {
              diagnostics.push(
                diagnostic(
                  'error',
                  'CEG_DUPLICATE_CONCEPT',
                  `concepts.${name}`,
                  `Duplicate concept "${name}".`
                )
              );
              continue;
            }
            const concept = readOwnField(rawConcepts, name);
            if (concept !== undefined) {
              if (!isPlainRecord(concept)) {
                diagnostics.push(
                  diagnostic(
                    'error',
                    'CEG_SOURCE_INVALID',
                    `concepts.${name}`,
                    `Concept "${name}" must be a plain object.`
                  )
                );
                continue;
              }
              source = {
                ...source,
                concepts: { ...source.concepts, [name]: concept as CegConcept },
              };
            }
          }
        } catch {
          diagnostics.push(
            diagnostic(
              'error',
              'CEG_SOURCE_INVALID',
              `parts[${partIndex}].concepts`,
              'concepts could not be read.'
            )
          );
        }
      }
    }
    if (rawEvidence !== undefined) {
      if (!isPlainRecord(rawEvidence)) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_SOURCE_INVALID',
            `parts[${partIndex}].evidence`,
            'evidence must be a plain object.'
          )
        );
      } else {
        try {
          for (const alias of Object.keys(rawEvidence).sort(compareText)) {
            if (isReservedObjectKey(alias)) {
              diagnostics.push(
                diagnostic(
                  'error',
                  'CEG_INVALID_IDENTIFIER',
                  `evidence.${alias}`,
                  `Reserved evidence alias "${alias}".`
                )
              );
              continue;
            }
            if (REFLECT_APPLY(HAS_OWN, source.evidence, [alias])) {
              diagnostics.push(
                diagnostic(
                  'error',
                  'CEG_DUPLICATE_EVIDENCE',
                  `evidence.${alias}`,
                  `Duplicate evidence alias "${alias}".`
                )
              );
              continue;
            }
            const selector = readOwnField(rawEvidence, alias);
            if (selector !== undefined) {
              if (!isPlainRecord(selector)) {
                diagnostics.push(
                  diagnostic(
                    'error',
                    'CEG_SOURCE_INVALID',
                    `evidence.${alias}`,
                    `Evidence selector "${alias}" must be a plain object.`
                  )
                );
                continue;
              }
              source = {
                ...source,
                evidence: {
                  ...source.evidence,
                  [alias]: cloneSelector(selector as CegEvidenceSelector),
                },
              };
            }
          }
        } catch {
          diagnostics.push(
            diagnostic(
              'error',
              'CEG_SOURCE_INVALID',
              `parts[${partIndex}].evidence`,
              'evidence could not be read.'
            )
          );
        }
      }
    }
    let nextRelations = source.relations;
    if (rawRelations !== undefined) {
      const denseRel = readDenseArraySafe(rawRelations);
      if (!denseRel.ok) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_SOURCE_INVALID',
            `parts[${partIndex}].relations`,
            'relations must be a dense array.'
          )
        );
      } else {
        nextRelations = [
          ...source.relations,
          ...(denseRel.items as CegRelationSource[]),
        ];
      }
    }
    let nextBindings = source.bindings;
    if (rawBindings !== undefined) {
      const denseBind = readDenseArraySafe(rawBindings);
      if (!denseBind.ok) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_SOURCE_INVALID',
            `parts[${partIndex}].bindings`,
            'bindings must be a dense array.'
          )
        );
      } else {
        nextBindings = [
          ...source.bindings,
          ...(denseBind.items as CegBindingSource[]),
        ];
      }
    }
    let nextRequirements = source.requirements;
    if (rawRequirements !== undefined) {
      const denseReq = readDenseArraySafe(rawRequirements);
      if (!denseReq.ok) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_SOURCE_INVALID',
            `parts[${partIndex}].requirements`,
            'requirements must be a dense array.'
          )
        );
      } else {
        nextRequirements = [
          ...source.requirements,
          ...(denseReq.items as string[]),
        ];
      }
    }
    source = {
      ...source,
      relations: nextRelations,
      bindings: nextBindings,
      requirements: nextRequirements,
    };
  }
  if (hasErrors(diagnostics)) {
    return {
      source: canonicalCegSource(source),
      diagnostics: sortDiagnostics(diagnostics),
    };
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
    if (concept.label !== undefined)
      lines.push(`    label: ${yamlScalar(concept.label)}`);
    if (concept.note !== undefined)
      lines.push(`    note: ${yamlScalar(concept.note)}`);
  }
  const aliases = Object.keys(canonical.evidence);
  if (aliases.length > 0) lines.push('evidence:');
  for (const alias of aliases) {
    const selector = canonical.evidence[alias];
    lines.push(`  ${yamlKey(alias)}:`);
    if (!selector) continue;
    if ('objectId' in selector)
      lines.push(`    objectId: ${yamlScalar(selector.objectId)}`);
    if ('source' in selector) {
      lines.push(`    source: ${yamlScalar(selector.source)}`);
      if (selector.namespace !== undefined)
        lines.push(`    namespace: ${yamlScalar(selector.namespace)}`);
    }
    if ('locator' in selector)
      lines.push(`    locator: ${yamlScalar(selector.locator)}`);
    if ('meta' in selector) {
      lines.push('    meta:');
      for (const key of Object.keys(selector.meta).sort(compareText)) {
        lines.push(
          `      ${yamlKey(key)}: ${yamlScalar(selector.meta[key] ?? '')}`
        );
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
    for (const requirement of binding.requirements)
      lines.push(`      - ${yamlScalar(requirement)}`);
    if (binding.authority !== undefined)
      lines.push(`    authority: ${binding.authority}`);
    if (binding.unauthorized === true) lines.push('    unauthorized: true');
    if (binding.validFrom !== undefined)
      lines.push(`    validFrom: ${yamlScalar(binding.validFrom)}`);
    if (binding.validUntil !== undefined)
      lines.push(`    validUntil: ${yamlScalar(binding.validUntil)}`);
    if (binding.provenance !== undefined)
      lines.push(`    provenance: ${yamlScalar(binding.provenance)}`);
  }
  if (canonical.requirements.length > 0) lines.push('requirements:');
  for (const requirement of canonical.requirements)
    lines.push(`  - ${yamlScalar(requirement)}`);
  return `${lines.join('\n')}\n`;
}

function yamlKey(value: string): string {
  return /^[A-Za-z0-9_./][A-Za-z0-9_./-]*$/u.test(value)
    ? value
    : JSON.stringify(value);
}

function yamlScalar(value: string): string {
  if (value.length === 0) return '""';
  if (
    /^(true|false|null|~)$/iu.test(value) ||
    /^-?(0|[1-9][0-9]*)$/.test(value)
  )
    return JSON.stringify(value);
  if (
    /[\u0000-\u001f\u007f\u2028\u2029]|[:#{}[\],&*!|>'"%@`]|^\s|\s$|^(?:-|-\s|\?(?:\s|$))/u.test(
      value
    )
  ) {
    return JSON.stringify(value);
  }
  return value;
}
