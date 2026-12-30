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

const MAX_CATALOG_OBJECTS = 100_000;
const MAX_CATALOG_META_KEYS = 10_000;

type NodeUtilTypes = {
  isNativeError?: (value: unknown) => boolean;
  isDate?: (value: unknown) => boolean;
  isMap?: (value: unknown) => boolean;
  isSet?: (value: unknown) => boolean;
  isWeakMap?: (value: unknown) => boolean;
  isWeakSet?: (value: unknown) => boolean;
  isPromise?: (value: unknown) => boolean;
  isRegExp?: (value: unknown) => boolean;
  isAnyArrayBuffer?: (value: unknown) => boolean;
  isArrayBufferView?: (value: unknown) => boolean;
  isBoxedPrimitive?: (value: unknown) => boolean;
  isArgumentsObject?: (value: unknown) => boolean;
  isMapIterator?: (value: unknown) => boolean;
  isSetIterator?: (value: unknown) => boolean;
  isGeneratorObject?: (value: unknown) => boolean;
  isAsyncFunction?: (value: unknown) => boolean;
  isExternal?: (value: unknown) => boolean;
  isModuleNamespaceObject?: (value: unknown) => boolean;
  isKeyObject?: (value: unknown) => boolean;
  isCryptoKey?: (value: unknown) => boolean;
  isProxy?: (value: unknown) => boolean;
};

function loadNodeUtilTypes(): NodeUtilTypes | undefined {
  try {
    const proc = (
      globalThis as unknown as {
        process?: { getBuiltinModule?: (id: string) => unknown };
      }
    ).process;
    if (typeof proc?.getBuiltinModule === 'function') {
      const mod = proc.getBuiltinModule('node:util') as
        { types?: NodeUtilTypes } | undefined;
      if (mod?.types && typeof mod.types === 'object') {
        return mod.types;
      }
    }
  } catch {
    // non-Node or restricted runtime
  }
  return undefined;
}

const NODE_UTIL_TYPES = loadNodeUtilTypes();
const OBJECT_PROTO = Object.prototype;
const HAS_OWN = OBJECT_PROTO.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const OBJ_GET_OWN_PROPERTY_SYMBOLS = Object.getOwnPropertySymbols;
const OBJ_TO_STRING = OBJECT_PROTO.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const ARRAY_BUFFER_IS_VIEW = ArrayBuffer.isView;
const REFLECT_APPLY = Reflect.apply;
const SYMBOL_TO_STRING_TAG = Symbol.toStringTag;
const ERROR_CTOR = Error;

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
const REGEXP_SOURCE = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? OBJ_GET_OWN_PROPERTY_DESCRIPTOR(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const TYPED_ARRAY_TO_STRING_TAG = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  SYMBOL_TO_STRING_TAG
)?.get;
const DATA_VIEW_BUFFER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  DataView.prototype,
  'buffer'
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const MAP_ITERATOR_NEXT = (() => {
  try {
    return (
      new Map().entries() as unknown as {
        next?: (...args: unknown[]) => unknown;
      }
    ).next;
  } catch {
    return undefined;
  }
})();
const SET_ITERATOR_NEXT = (() => {
  try {
    return (
      new Set().values() as unknown as {
        next?: (...args: unknown[]) => unknown;
      }
    ).next;
  } catch {
    return undefined;
  }
})();
const ARRAY_ITERATOR_NEXT = (() => {
  try {
    return (
      [][Symbol.iterator]() as unknown as {
        next?: (...args: unknown[]) => unknown;
      }
    ).next;
  } catch {
    return undefined;
  }
})();
const STRING_ITERATOR_NEXT = (() => {
  try {
    return (
      ''[Symbol.iterator]() as unknown as {
        next?: (...args: unknown[]) => unknown;
      }
    ).next;
  } catch {
    return undefined;
  }
})();
const REGEXP_STRING_ITERATOR_NEXT = (() => {
  try {
    return (
      ''.matchAll(/a/g) as unknown as {
        next?: (...args: unknown[]) => unknown;
      }
    ).next;
  } catch {
    return undefined;
  }
})();
const GENERATOR_RETURN = (() => {
  try {
    return (
      (function* () {})() as unknown as {
        return?: (...args: unknown[]) => unknown;
      }
    ).return;
  } catch {
    return undefined;
  }
})();
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

function getProtoGetter(
  ctorName: string,
  prop: string
): (() => unknown) | undefined {
  try {
    const ctor = (globalThis as unknown as Record<string, unknown>)[ctorName];
    if (typeof ctor !== 'function') return undefined;
    const proto = (ctor as { prototype?: object }).prototype;
    if (!proto) return undefined;
    return OBJ_GET_OWN_PROPERTY_DESCRIPTOR(proto, prop)?.get;
  } catch {
    return undefined;
  }
}

function getProtoMethod(
  ctorName: string,
  prop: string
): ((...args: unknown[]) => unknown) | undefined {
  try {
    const ctor = (globalThis as unknown as Record<string, unknown>)[ctorName];
    if (typeof ctor !== 'function') return undefined;
    const proto = (ctor as { prototype?: Record<string, unknown> }).prototype;
    const fn = proto?.[prop];
    return typeof fn === 'function'
      ? (fn as (...args: unknown[]) => unknown)
      : undefined;
  } catch {
    return undefined;
  }
}

function getIntlProbe(
  ctorName: string,
  prop: string,
  isGetter = false
): ((...args: unknown[]) => unknown) | undefined {
  try {
    const intlObj = (
      globalThis as unknown as {
        Intl?: Record<string, { prototype?: Record<string, unknown> }>;
      }
    ).Intl;
    const proto = intlObj?.[ctorName]?.prototype;
    if (!proto) return undefined;
    if (isGetter) {
      return OBJ_GET_OWN_PROPERTY_DESCRIPTOR(proto, prop)?.get;
    }
    const fn = proto[prop];
    return typeof fn === 'function'
      ? (fn as (...args: unknown[]) => unknown)
      : undefined;
  } catch {
    return undefined;
  }
}

function collectHostBrandSymbols(): ReadonlyArray<symbol> {
  const syms = new Set<symbol>();
  const factories: Array<() => unknown> = [
    () => (typeof EventTarget === 'function' ? new EventTarget() : null),
    () => (typeof FormData === 'function' ? new FormData() : null),
    () => (typeof Response === 'function' ? new Response() : null),
    () =>
      typeof Request === 'function' ? new Request('http://localhost') : null,
    () => {
      if (typeof MessageChannel !== 'function') return null;
      const ch = new MessageChannel();
      const port = ch.port1;
      ch.port1.close();
      ch.port2.close();
      return port;
    },
  ];
  for (const make of factories) {
    try {
      const inst = make();
      if (inst && typeof inst === 'object') {
        for (const sym of OBJ_GET_OWN_PROPERTY_SYMBOLS(inst)) {
          syms.add(sym);
        }
      }
    } catch {
      // global unavailable in this runtime
    }
  }
  return [...syms];
}

function collectProtoSymbolGetters(ctorName: string): ReadonlyArray<Function> {
  const getters: Function[] = [];
  try {
    const ctor = (globalThis as unknown as Record<string, unknown>)[ctorName];
    if (typeof ctor !== 'function') return getters;
    const proto = (ctor as { prototype?: object }).prototype;
    if (!proto) return getters;
    for (const sym of OBJ_GET_OWN_PROPERTY_SYMBOLS(proto)) {
      const getter = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(proto, sym)?.get;
      if (typeof getter !== 'function') continue;
      let throwsOnPlain = false;
      try {
        REFLECT_APPLY(getter, {}, []);
      } catch {
        throwsOnPlain = true;
      }
      if (throwsOnPlain) getters.push(getter);
    }
  } catch {
    // ignore unavailable constructor
  }
  return getters;
}

const HOST_BRAND_SYMBOLS = collectHostBrandSymbols();

const CORE_SLOT_PROBES: ReadonlyArray<[Function, unknown[]]> = [
  [DATE_GET_TIME, []],
  [MAP_HAS, [undefined]],
  [SET_HAS, [undefined]],
  [WEAK_MAP_HAS, [WEAK_PROBE]],
  [WEAK_SET_HAS, [WEAK_PROBE]],
  [PROMISE_THEN, [NOOP, NOOP]],
  [STRING_VALUE_OF, []],
  [NUMBER_VALUE_OF, []],
  [BOOLEAN_VALUE_OF, []],
  [SYMBOL_VALUE_OF, []],
  ...(BIGINT_VALUE_OF
    ? ([[BIGINT_VALUE_OF, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(REGEXP_SOURCE
    ? ([[REGEXP_SOURCE, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(ARRAY_BUFFER_BYTE_LENGTH
    ? ([[ARRAY_BUFFER_BYTE_LENGTH, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(SHARED_ARRAY_BUFFER_BYTE_LENGTH
    ? ([[SHARED_ARRAY_BUFFER_BYTE_LENGTH, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(DATA_VIEW_BUFFER
    ? ([[DATA_VIEW_BUFFER, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(MAP_ITERATOR_NEXT
    ? ([[MAP_ITERATOR_NEXT, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(SET_ITERATOR_NEXT
    ? ([[SET_ITERATOR_NEXT, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(GENERATOR_RETURN
    ? ([[GENERATOR_RETURN, []]] as Array<[Function, unknown[]]>)
    : []),
];

const EXTRA_HOST_PROBES: ReadonlyArray<[Function, unknown[]]> = [
  ...(WEAK_REF_DEREF
    ? ([[WEAK_REF_DEREF, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(FINALIZATION_REGISTRY_UNREGISTER
    ? ([[FINALIZATION_REGISTRY_UNREGISTER, [WEAK_PROBE]]] as Array<
        [Function, unknown[]]
      >)
    : []),
  ...(ARRAY_ITERATOR_NEXT
    ? ([[ARRAY_ITERATOR_NEXT, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(STRING_ITERATOR_NEXT
    ? ([[STRING_ITERATOR_NEXT, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(REGEXP_STRING_ITERATOR_NEXT
    ? ([[REGEXP_STRING_ITERATOR_NEXT, []]] as Array<[Function, unknown[]]>)
    : []),
  ...([
    [getProtoGetter('DOMException', 'name'), []],
    [getProtoGetter('AbortController', 'signal'), []],
    [getProtoGetter('AbortSignal', 'aborted'), []],
    [getProtoGetter('URL', 'href'), []],
    [getProtoGetter('URLSearchParams', 'size'), []],
    [getProtoMethod('URLSearchParams', 'entries'), []],
    [
      getProtoMethod('EventTarget', 'removeEventListener'),
      ['__knolo_probe__', NOOP],
    ],
    [getProtoGetter('Event', 'type'), []],
    [getProtoMethod('Headers', 'has'), ['x']],
    ...collectProtoSymbolGetters('Headers').map(
      (getter) => [getter, []] as [Function, unknown[]]
    ),
    [getProtoMethod('FormData', 'has'), ['x']],
    [getProtoGetter('Response', 'status'), []],
    [getProtoGetter('Request', 'url'), []],
    [getProtoGetter('Blob', 'size'), []],
    [getProtoGetter('TextEncoder', 'encoding'), []],
    [getProtoGetter('TextDecoder', 'encoding'), []],
    [getProtoGetter('ReadableStream', 'locked'), []],
    [getProtoGetter('WritableStream', 'locked'), []],
    [getProtoGetter('TransformStream', 'readable'), []],
    [getProtoGetter('MessageChannel', 'port1'), []],
    [getIntlProbe('DateTimeFormat', 'resolvedOptions'), []],
    [getIntlProbe('NumberFormat', 'resolvedOptions'), []],
    [getIntlProbe('Collator', 'resolvedOptions'), []],
    [getIntlProbe('PluralRules', 'resolvedOptions'), []],
    [getIntlProbe('RelativeTimeFormat', 'resolvedOptions'), []],
    [getIntlProbe('ListFormat', 'resolvedOptions'), []],
    [getIntlProbe('Segmenter', 'resolvedOptions'), []],
    [getIntlProbe('DisplayNames', 'resolvedOptions'), []],
    [getIntlProbe('Locale', 'baseName', true), []],
  ].filter(([fn]) => typeof fn === 'function') as Array<[Function, unknown[]]>),
];

const SLOT_CLEARED_OBJECTS = new WeakSet<object>();

function hasOwn(record: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(HAS_OWN, record, [key]);
}

function safeIsArray(value: unknown): value is unknown[] {
  try {
    return ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
}

function safeIsArrayBufferView(value: unknown): boolean {
  try {
    return ARRAY_BUFFER_IS_VIEW(value);
  } catch {
    return false;
  }
}

function hasNodeUtilBrand(value: object): boolean {
  const types = NODE_UTIL_TYPES;
  if (!types) return false;
  try {
    if (types.isPromise?.(value)) {
      try {
        REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
      } catch {
        // ignore hostile species constructor
      }
      return true;
    }
    if (
      types.isNativeError?.(value) ||
      types.isDate?.(value) ||
      types.isMap?.(value) ||
      types.isSet?.(value) ||
      types.isWeakMap?.(value) ||
      types.isWeakSet?.(value) ||
      types.isRegExp?.(value) ||
      types.isAnyArrayBuffer?.(value) ||
      types.isArrayBufferView?.(value) ||
      types.isBoxedPrimitive?.(value) ||
      types.isArgumentsObject?.(value) ||
      types.isMapIterator?.(value) ||
      types.isSetIterator?.(value) ||
      types.isGeneratorObject?.(value) ||
      types.isAsyncFunction?.(value) ||
      types.isExternal?.(value) ||
      types.isModuleNamespaceObject?.(value)
    ) {
      return true;
    }
    if (OBJ_GET_OWN_PROPERTY_SYMBOLS(value).length > 0) {
      if (types.isKeyObject?.(value) || types.isCryptoKey?.(value)) {
        return true;
      }
    }
    return false;
  } catch {
    return true;
  }
}

function hasBuiltinBrand(value: object): boolean {
  for (const sym of HOST_BRAND_SYMBOLS) {
    if (hasOwn(value, sym)) return true;
  }
  if (hasNodeUtilBrand(value)) return true;
  const errCtor = ERROR_CTOR as unknown as { stackTraceLimit?: number };
  let savedLimit: number | undefined;
  let canSuppressStack = false;
  try {
    const desc = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(ERROR_CTOR, 'stackTraceLimit');
    if (
      desc &&
      !hasOwn(desc, 'get') &&
      !hasOwn(desc, 'set') &&
      desc.writable === true
    ) {
      savedLimit = errCtor.stackTraceLimit;
      errCtor.stackTraceLimit = 0;
      canSuppressStack = true;
    }
  } catch {
    canSuppressStack = false;
  }
  try {
    if (!NODE_UTIL_TYPES) {
      if (TYPED_ARRAY_TO_STRING_TAG) {
        try {
          if (
            REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined
          ) {
            return true;
          }
        } catch {
          // not a TypedArray
        }
      }
      for (const [fn, args] of CORE_SLOT_PROBES) {
        try {
          REFLECT_APPLY(fn, value, args);
          return true;
        } catch {
          // not this built-in slot
        }
      }
    }
    for (const [fn, args] of EXTRA_HOST_PROBES) {
      try {
        REFLECT_APPLY(fn, value, args);
        return true;
      } catch {
        // not this host built-in slot
      }
    }
    return false;
  } finally {
    if (canSuppressStack) {
      try {
        errCtor.stackTraceLimit = savedLimit;
      } catch {
        // ignore restore errors
      }
    }
  }
}

function defineOwn<T>(target: Record<string, T>, key: string, value: T): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

function isNonBuiltinObject(
  value: unknown,
  requirePlainProto: boolean
): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (safeIsArray(value) || safeIsArrayBufferView(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (requirePlainProto && proto !== OBJECT_PROTO && proto !== null) {
      return false;
    }
    if (hasOwn(value, SYMBOL_TO_STRING_TAG)) {
      return false;
    }
    if (proto !== OBJECT_PROTO && proto !== null) {
      let cursor: object | null = proto;
      while (cursor !== null) {
        if (hasOwn(cursor, SYMBOL_TO_STRING_TAG)) return false;
        cursor = OBJ_GET_PROTOTYPE_OF(cursor);
      }
    }
    if (value instanceof ERROR_CTOR) {
      return false;
    }
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    if (SLOT_CLEARED_OBJECTS.has(value)) return true;
    if (hasBuiltinBrand(value)) return false;
    if (
      NODE_UTIL_TYPES !== undefined &&
      NODE_UTIL_TYPES.isProxy?.(value) === false
    ) {
      SLOT_CLEARED_OBJECTS.add(value);
    }
    return true;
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
  record: object,
  key: string
): { ok: true; present: boolean; value: unknown } | { ok: false } {
  try {
    const desc = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(record, key);
    if (!desc) return { ok: true, present: false, value: undefined };
    if (hasOwn(desc, 'get') || hasOwn(desc, 'set')) {
      if (typeof desc.get !== 'function') {
        return { ok: true, present: true, value: undefined };
      }
      return {
        ok: true,
        present: true,
        value: REFLECT_APPLY(desc.get, record, []),
      };
    }
    return { ok: true, present: true, value: desc.value };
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
    !safeIsArray(rawObjectsField.value) ||
    typeof stateRootField.value !== 'string' ||
    typeof objectRootField.value !== 'string' ||
    typeof commitDigestField.value !== 'string' ||
    typeof knowledgeRootField.value !== 'string'
  ) {
    return null;
  }
  const rawObjects = rawObjectsField.value;
  let objLen: unknown;
  try {
    objLen = rawObjects.length;
  } catch {
    return null;
  }
  if (
    typeof objLen !== 'number' ||
    !Number.isSafeInteger(objLen) ||
    objLen < 0 ||
    Object.is(objLen, -0) ||
    objLen > MAX_CATALOG_OBJECTS
  ) {
    return null;
  }
  let objectKeyCount: number;
  try {
    objectKeyCount = Object.keys(rawObjects).length;
  } catch {
    return null;
  }
  if (objectKeyCount < objLen) {
    return null;
  }
  const objects: EvidenceObject[] = [];
  for (let i = 0; i < objLen; i += 1) {
    let beforeLen: unknown;
    try {
      beforeLen = rawObjects.length;
    } catch {
      return null;
    }
    if (!Object.is(beforeLen, objLen)) return null;
    const elemField = safeOwn(rawObjects, String(i));
    if (!elemField.ok || !elemField.present) return null;
    let afterLen: unknown;
    try {
      afterLen = rawObjects.length;
    } catch {
      return null;
    }
    if (!Object.is(afterLen, objLen)) return null;
    const raw = elemField.value;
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
      if (metaKeys.length > MAX_CATALOG_META_KEYS) return null;
      for (const k of metaKeys) {
        const metaField = safeOwn(rawMeta, k);
        if (
          !metaField.ok ||
          !metaField.present ||
          typeof metaField.value !== 'string'
        ) {
          return null;
        }
        defineOwn(meta, k, metaField.value);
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
  let endLen: unknown;
  try {
    endLen = rawObjects.length;
  } catch {
    return null;
  }
  if (!Object.is(endLen, objLen)) return null;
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
    const propField = safeOwn(value, key);
    if (!propField.ok) {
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
    if (!propField.present) continue;
    defineOwn(normalized, key, propField.value);
  }
  defineOwn(normalized, 'format', CEG_IMPORT_MAP_FORMAT);
  return { ok: true, value: normalized };
}
