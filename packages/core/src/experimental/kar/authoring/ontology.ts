import { canonicalize } from '../canonicalize.js';
import type { KarImageInput } from '../v5.js';
import {
  openEvidenceCatalog,
  resolveEvidenceSelector,
  type EvidenceCatalog,
  type EvidenceObject,
} from './catalog.js';
import { CEG_IMPORT_MAP_FORMAT } from './constants.js';
import {
  diagnostic,
  sortDiagnostics,
  type CegDiagnostic,
} from './diagnostics.js';
import {
  CEG_ONTOLOGY_MAP_FORMAT,
  CEG_PRODUCER_RUN_FORMAT,
  ONTOLOGY_PRODUCER_ID,
  ONTOLOGY_PRODUCER_VERSION,
  domainPackRoot,
  interpretDomainPack,
  type DomainPackV1,
} from './domain.js';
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

export function createOntologyCegProducer(options: {
  ontology: unknown;
  mapping: unknown;
  auto?: boolean;
}): {
  id: string;
  version: string;
  produce(input?: { image?: KarImageInput }): Promise<CegSourceV1>;
} {
  if (!isRecord(options)) {
    throw new Error('Ontology producer options must be an object.');
  }
  const ontologyField = safeOwn(options, 'ontology');
  const mappingField = safeOwn(options, 'mapping');
  const autoField = safeOwn(options, 'auto');
  if (!ontologyField.ok || !mappingField.ok || !autoField.ok) {
    throw new Error('Ontology producer options could not be read.');
  }
  const ontology = ontologyField.value;
  const mapping = mappingField.value;
  const auto = autoField.value === true;
  return {
    id: ONTOLOGY_PRODUCER_ID,
    version: ONTOLOGY_PRODUCER_VERSION,
    async produce(input) {
      if (input !== undefined && !isRecord(input)) {
        throw new Error('CEG_PRODUCER_OUTPUT_INVALID');
      }
      let image: KarImageInput | undefined;
      if (input !== undefined) {
        const imageField = safeOwn(input, 'image');
        if (!imageField.ok) {
          throw new Error('CEG_PRODUCER_OUTPUT_INVALID');
        }
        image = imageField.value as KarImageInput | undefined;
      }
      const ran = runOntologyProducer({ ontology, mapping, image, auto });
      if (!ran.ok)
        throw new Error(ran.diagnostics.map((item) => item.code).join(','));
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
}):
  | { ok: true; run: CegProducerRun }
  | { ok: false; diagnostics: CegDiagnostic[] } {
  if (!isRecord(input)) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_PRODUCER_OUTPUT_INVALID',
          '',
          'Ontology producer input must be an object.'
        ),
      ],
    };
  }
  const ontologyField = safeOwn(input, 'ontology');
  const mappingField = safeOwn(input, 'mapping');
  const imageField = safeOwn(input, 'image');
  const catalogField = safeOwn(input, 'catalog');
  const domainPackField = safeOwn(input, 'domainPack');
  const autoField = safeOwn(input, 'auto');
  if (
    !ontologyField.ok ||
    !mappingField.ok ||
    !imageField.ok ||
    !catalogField.ok ||
    !domainPackField.ok ||
    !autoField.ok
  ) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_PRODUCER_OUTPUT_INVALID',
          '',
          'Ontology producer input could not be read.'
        ),
      ],
    };
  }
  const inputOntology = ontologyField.value;
  const inputMapping = mappingField.value;
  const inputImage = imageField.value as KarImageInput | undefined;
  const inputCatalog = catalogField.value;
  const inputDomainPack = domainPackField.value;
  const inputAuto = autoField.value === true;

  let validatedPack: DomainPackV1 | undefined;
  if (inputDomainPack !== undefined) {
    let interpreted: ReturnType<typeof interpretDomainPack>;
    try {
      interpreted = interpretDomainPack(inputDomainPack);
    } catch {
      return {
        ok: false,
        diagnostics: [
          diagnostic(
            'error',
            'CEG_DOMAIN_INVALID',
            'domainPack',
            'Domain pack could not be interpreted.'
          ),
        ],
      };
    }
    if (!interpreted.ok) {
      return { ok: false, diagnostics: interpreted.diagnostics };
    }
    validatedPack = interpreted.pack;
  }

  const mapping = normalizeMapping(inputMapping);
  if (!mapping.ok) return mapping;
  let imported: ReturnType<typeof importJsonGraph>;
  try {
    imported = importJsonGraph(inputOntology, mapping.value);
  } catch {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_PRODUCER_OUTPUT_INVALID',
          'ontology',
          'Ontology input could not be imported.'
        ),
      ],
    };
  }
  if (!imported.ok) return imported;
  let opened:
    | { ok: true; catalog: EvidenceCatalog }
    | { ok: false; diagnostics: CegDiagnostic[] }
    | null = null;
  if (inputCatalog !== undefined) {
    const snappedCatalog = snapshotCatalog(inputCatalog);
    if (!snappedCatalog) {
      return {
        ok: false,
        diagnostics: [
          diagnostic(
            'error',
            'CEG_PRODUCER_OUTPUT_INVALID',
            'catalog',
            'Evidence catalog must have objects and root digests.'
          ),
        ],
      };
    }
    opened = { ok: true as const, catalog: snappedCatalog };
  } else if (inputImage !== undefined) {
    opened = openEvidenceCatalog(inputImage);
  }
  if (inputImage !== undefined && opened && !opened.ok) return opened;
  const diagnostics = [...imported.diagnostics];
  const source = imported.source;
  if (opened && opened.ok) {
    for (const [alias, selector] of Object.entries(source.evidence)) {
      const resolved = resolveEvidenceSelector(
        selector,
        opened.catalog,
        `evidence.${alias}`
      );
      if (!resolved.ok) diagnostics.push(resolved.diagnostic);
    }
  }
  if (diagnostics.some((item) => item.severity === 'error'))
    return { ok: false, diagnostics: sortDiagnostics(diagnostics) };
  const state: ProposalState = inputAuto ? 'ACCEPTED' : 'NEEDS_REVIEW';
  const observations: CegObservation[] = [];
  const proposals: CegProposal[] = [];
  for (const [alias, selector] of Object.entries(source.evidence).sort(
    ([left], [right]) => (left < right ? -1 : left > right ? 1 : 0)
  )) {
    const evidenceId = selectorObjectId(selector) ?? alias;
    const observation = baseObservation(
      evidenceId,
      `ontology.evidence.${alias}`,
      selector
    );
    observations.push(observation);
  }
  for (const name of Object.keys(source.concepts).sort()) {
    proposals.push(
      proposalFor(
        { concepts: { [name]: source.concepts[name] ?? {} } },
        state,
        `ontology.concept.${name}`,
        undefined
      )
    );
  }
  for (const relation of source.relations) {
    proposals.push(
      proposalFor(
        { relations: [relation] },
        state,
        `ontology.relation.${relation.from}.${relation.type}.${relation.to}`,
        undefined
      )
    );
  }
  for (const binding of source.bindings) {
    const selector = hasOwn(source.evidence, binding.evidence)
      ? source.evidence[binding.evidence]
      : undefined;
    const concept = hasOwn(source.concepts, binding.concept)
      ? (source.concepts[binding.concept] ?? {})
      : {};
    const evidenceId = selectorObjectId(selector) ?? binding.evidence;
    const observation =
      observations.find((item) => item.evidenceId === evidenceId) ??
      baseObservation(evidenceId, `ontology.binding.${binding.concept}`, {
        objectId: evidenceId,
      });
    if (!observations.includes(observation)) observations.push(observation);
    proposals.push(
      proposalFor(
        {
          concepts: { [binding.concept]: concept },
          evidence: {
            [binding.evidence]: selector ?? { objectId: evidenceId },
          },
          bindings: [binding],
          requirements: [...binding.requirements],
        },
        state,
        `ontology.binding.${binding.concept}`,
        observation.id,
        evidenceId
      )
    );
  }
  diagnostics.push(...relationConflicts(source.relations));
  const accepted = state === 'ACCEPTED' ? source : emptySource();
  const root = validatedPack ? domainPackRoot(validatedPack) : undefined;
  const configRoot = producerConfigRoot({
    producerId: ONTOLOGY_PRODUCER_ID,
    producerVersion: ONTOLOGY_PRODUCER_VERSION,
    limits: { auto: inputAuto },
  });
  const image =
    opened && opened.ok
      ? {
          stateRoot: opened.catalog.stateRoot,
          objectRoot: opened.catalog.objectRoot,
          commitDigest: opened.catalog.commitDigest,
          knowledgeRoot: opened.catalog.knowledgeRoot,
        }
      : undefined;
  const run: CegProducerRun = {
    format: CEG_PRODUCER_RUN_FORMAT,
    producer: { id: ONTOLOGY_PRODUCER_ID, version: ONTOLOGY_PRODUCER_VERSION },
    fragment: accepted,
    diagnostics: sortDiagnostics(diagnostics),
    observations: observations.sort((left, right) =>
      left.id < right.id ? -1 : left.id > right.id ? 1 : 0
    ),
    proposals: proposals.sort((left, right) =>
      left.id < right.id ? -1 : left.id > right.id ? 1 : 0
    ),
    provenance: {
      producerId: ONTOLOGY_PRODUCER_ID,
      producerVersion: ONTOLOGY_PRODUCER_VERSION,
      ...packProvenance(validatedPack, root),
      ...(image ? { image } : {}),
      configRoot,
      inputRoot: producerInputRoot({ configRoot, domainPackRoot: root, image }),
    },
  };
  return { ok: true, run: canonicalRun(run) };
}

function proposalFor(
  fragment: CegProposal['fragment'],
  state: ProposalState,
  ruleId: string,
  observationId?: string,
  evidenceId?: string
): CegProposal {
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

function baseObservation(
  evidenceId: string,
  ruleId: string,
  selector: CegEvidenceSelector
): CegObservation {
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
const ARRAY_BUFFER_BYTE_LENGTH_GETTER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER =
  typeof SharedArrayBuffer === 'function'
    ? OBJ_GET_OWN_PROPERTY_DESCRIPTOR(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const REGEXP_SOURCE_GETTER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  RegExp.prototype,
  'source'
)?.get;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

const INTERNAL_SLOT_PROBES: ReadonlyArray<
  ((...args: never[]) => unknown) | undefined
> = [
  MAP_SIZE_GETTER,
  SET_SIZE_GETTER,
  ARRAY_BUFFER_BYTE_LENGTH_GETTER,
  SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER,
  DATE_GET_TIME,
  REGEXP_SOURCE_GETTER,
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

function isNonBuiltinObject(
  value: unknown,
  requirePlainProto: boolean
): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value) || ARRAY_BUFFER_IS_VIEW(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (requirePlainProto && proto !== OBJECT_PROTO && proto !== null) {
      return false;
    }
    if (REFLECT_APPLY(OBJ_HAS_OWN, value, [SYMBOL_TO_STRING_TAG])) {
      return false;
    }
    if (
      proto !== OBJECT_PROTO &&
      proto !== null &&
      SYMBOL_TO_STRING_TAG in value
    ) {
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return isNonBuiltinObject(value, false);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return isNonBuiltinObject(value, true);
}

function safeOwn(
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

function snapshotCatalog(value: unknown): EvidenceCatalog | null {
  if (!isPlainObject(value)) return null;
  const rawObjectsField = safeOwn(value, 'objects');
  const stateRootField = safeOwn(value, 'stateRoot');
  const objectRootField = safeOwn(value, 'objectRoot');
  const commitDigestField = safeOwn(value, 'commitDigest');
  const knowledgeRootField = safeOwn(value, 'knowledgeRoot');
  if (
    !rawObjectsField.ok ||
    !stateRootField.ok ||
    !objectRootField.ok ||
    !commitDigestField.ok ||
    !knowledgeRootField.ok
  ) {
    return null;
  }
  if (
    !Array.isArray(rawObjectsField.value) ||
    typeof stateRootField.value !== 'string' ||
    typeof objectRootField.value !== 'string' ||
    typeof commitDigestField.value !== 'string' ||
    typeof knowledgeRootField.value !== 'string'
  ) {
    return null;
  }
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
    if (!isPlainObject(raw)) return null;
    const idField = safeOwn(raw, 'id');
    const textField = safeOwn(raw, 'text');
    const kindField = safeOwn(raw, 'kind');
    const sourceField = safeOwn(raw, 'source');
    const namespaceField = safeOwn(raw, 'namespace');
    const locatorField = safeOwn(raw, 'locator');
    const rawMetaField = safeOwn(raw, 'meta');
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
      if (!isPlainObject(rawMeta)) return null;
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
        if (typeof v !== 'string') return null;
        defineOwn(meta, k, v);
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
  return {
    objects,
    stateRoot: stateRootField.value,
    objectRoot: objectRootField.value,
    commitDigest: commitDigestField.value,
    knowledgeRoot: knowledgeRootField.value,
  };
}

function selectorObjectId(
  selector: CegEvidenceSelector | undefined
): string | undefined {
  if (!isRecord(selector)) return undefined;
  const idField = safeOwn(selector, 'objectId');
  return idField.ok &&
    typeof idField.value === 'string' &&
    idField.value.length > 0
    ? idField.value
    : undefined;
}

function normalizeMapping(
  value: unknown
): { ok: true; value: unknown } | { ok: false; diagnostics: CegDiagnostic[] } {
  if (!isRecord(value)) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_PRODUCER_OUTPUT_INVALID',
          'mapping',
          'Ontology mapping must be an object.'
        ),
      ],
    };
  }
  const formatField = safeOwn(value, 'format');
  if (
    !formatField.ok ||
    (formatField.value !== CEG_ONTOLOGY_MAP_FORMAT &&
      formatField.value !== CEG_IMPORT_MAP_FORMAT)
  ) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_PRODUCER_OUTPUT_INVALID',
          'mapping.format',
          'Mapping format must be ceg-ontology-map-1.'
        ),
      ],
    };
  }
  let keys: string[];
  try {
    keys = Object.keys(value);
  } catch {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_PRODUCER_OUTPUT_INVALID',
          'mapping',
          'Ontology mapping could not be read.'
        ),
      ],
    };
  }
  const normalized = Object.create(null) as Record<string, unknown>;
  for (const key of keys) {
    if (key === 'format') continue;
    let propValue: unknown;
    try {
      propValue = value[key];
    } catch {
      return {
        ok: false,
        diagnostics: [
          diagnostic(
            'error',
            'CEG_PRODUCER_OUTPUT_INVALID',
            `mapping.${key}`,
            'Ontology mapping field could not be read.'
          ),
        ],
      };
    }
    defineOwn(normalized, key, propValue);
  }
  defineOwn(normalized, 'format', CEG_IMPORT_MAP_FORMAT);
  return { ok: true, value: normalized };
}
