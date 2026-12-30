import { canonicalize } from '../canonicalize.js';
import type { EvidenceCatalog } from './catalog.js';
import {
  diagnostic,
  isReservedObjectKey,
  sortDiagnostics,
  type CegDiagnostic,
} from './diagnostics.js';
import {
  CEG_MODEL_PROPOSALS_FORMAT,
  CEG_PRODUCER_RUN_FORMAT,
  MODEL_PRODUCER_ID,
  MODEL_PRODUCER_VERSION,
  compareText,
  domainPackRoot,
  type DomainPackV1,
} from './domain.js';
import { isRealDate } from './model.js';
import {
  canonicalRun,
  emptySource,
  observationId,
  packProvenance,
  producerConfigRoot,
  producerInputRoot,
  proposalId,
  textDigestOf,
  type CegAliasProposal,
  type CegObservation,
  type CegProducerRun,
  type CegProposal,
} from './proposals.js';

/**
 * Validates model proposal JSON. This module does not call a model.
 * Every proposal stays PROPOSED. autoAcceptModelOutput is false in this phase.
 */

const HAS_OWN = Function.prototype.call.bind(Object.prototype.hasOwnProperty);
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_SET_ADD = WeakSet.prototype.add;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

type UtilTypes = {
  isAnyArrayBuffer?: (value: unknown) => boolean;
  isArgumentsObject?: (value: unknown) => boolean;
  isArrayBufferView?: (value: unknown) => boolean;
  isBoxedPrimitive?: (value: unknown) => boolean;
  isCryptoKey?: (value: unknown) => boolean;
  isDate?: (value: unknown) => boolean;
  isExternal?: (value: unknown) => boolean;
  isGeneratorObject?: (value: unknown) => boolean;
  isKeyObject?: (value: unknown) => boolean;
  isMap?: (value: unknown) => boolean;
  isMapIterator?: (value: unknown) => boolean;
  isModuleNamespaceObject?: (value: unknown) => boolean;
  isNativeError?: (value: unknown) => boolean;
  isPromise?: (value: unknown) => boolean;
  isProxy?: (value: unknown) => boolean;
  isRegExp?: (value: unknown) => boolean;
  isSet?: (value: unknown) => boolean;
  isSetIterator?: (value: unknown) => boolean;
  isWeakMap?: (value: unknown) => boolean;
  isWeakSet?: (value: unknown) => boolean;
};

const GLOBAL_REF = globalThis as Record<string, unknown>;

const HOST_UTIL_TYPES: UtilTypes | undefined = (() => {
  try {
    const proc = GLOBAL_REF.process as
      { getBuiltinModule?: (id: string) => unknown } | undefined;
    const mod = proc?.getBuiltinModule?.('node:util/types') as
      UtilTypes | undefined;
    return mod && typeof mod.isDate === 'function' ? mod : undefined;
  } catch {
    return undefined;
  }
})();

const OWN_BRAND_SYMBOLS: symbol[] = (() => {
  const syms = new Set<symbol>();
  const sample = (factory: () => unknown): void => {
    try {
      const obj = factory();
      if (obj && typeof obj === 'object') {
        for (const sym of Object.getOwnPropertySymbols(obj)) syms.add(sym);
      }
    } catch {
      // runtime omits this global
    }
  };
  sample(() =>
    typeof GLOBAL_REF.EventTarget === 'function'
      ? new (GLOBAL_REF.EventTarget as new () => object)()
      : null
  );
  sample(() =>
    typeof GLOBAL_REF.Headers === 'function'
      ? new (GLOBAL_REF.Headers as new () => object)()
      : null
  );
  sample(() =>
    typeof GLOBAL_REF.FormData === 'function'
      ? new (GLOBAL_REF.FormData as new () => object)()
      : null
  );
  sample(() =>
    typeof GLOBAL_REF.Response === 'function'
      ? new (GLOBAL_REF.Response as new () => object)()
      : null
  );
  sample(() =>
    typeof GLOBAL_REF.Request === 'function'
      ? new (GLOBAL_REF.Request as new (url: string) => object)(
          'https://example.com'
        )
      : null
  );
  return [...syms];
})();

type BrandProbe = [Function | undefined, unknown[]];

function protoGetter(ctor: unknown, prop: string): Function | undefined {
  try {
    if (typeof ctor !== 'function') return undefined;
    return Object.getOwnPropertyDescriptor(
      (ctor as { prototype?: object }).prototype,
      prop
    )?.get;
  } catch {
    return undefined;
  }
}

function protoMethod(ctor: unknown, prop: string): Function | undefined {
  try {
    if (typeof ctor !== 'function') return undefined;
    const proto = (ctor as { prototype?: Record<string, unknown> }).prototype;
    return typeof proto?.[prop] === 'function'
      ? (proto[prop] as Function)
      : undefined;
  } catch {
    return undefined;
  }
}

function intlProbe(
  name: string,
  prop: string = 'resolvedOptions'
): Function | undefined {
  try {
    const intl = GLOBAL_REF.Intl as Record<string, unknown> | undefined;
    const ctor = intl?.[name] as
      { prototype?: Record<string, unknown> } | undefined;
    if (!ctor?.prototype) return undefined;
    if (prop === 'resolvedOptions') {
      return typeof ctor.prototype.resolvedOptions === 'function'
        ? (ctor.prototype.resolvedOptions as Function)
        : undefined;
    }
    return Object.getOwnPropertyDescriptor(ctor.prototype, prop)?.get;
  } catch {
    return undefined;
  }
}

const HEADERS_SYMBOL_PROBES: BrandProbe[] = (() => {
  const out: BrandProbe[] = [];
  try {
    const headersProto =
      typeof GLOBAL_REF.Headers === 'function'
        ? (GLOBAL_REF.Headers as { prototype?: object }).prototype
        : undefined;
    if (!headersProto) return out;
    for (const sym of Object.getOwnPropertySymbols(headersProto)) {
      const getter = Object.getOwnPropertyDescriptor(headersProto, sym)?.get;
      if (typeof getter !== 'function') continue;
      try {
        REFLECT_APPLY(getter, {}, []);
      } catch {
        out.push([getter, []]);
      }
    }
  } catch {
    // ignore
  }
  return out;
})();

const FALLBACK_JS_PROBES: BrandProbe[] = [
  [Date.prototype.valueOf, []],
  [protoGetter(RegExp, 'source'), []],
  [protoGetter(Map, 'size'), []],
  [protoGetter(Set, 'size'), []],
  [WeakMap.prototype.has, [WEAK_PROBE]],
  [WeakSet.prototype.has, [WEAK_PROBE]],
  [PROMISE_THEN, [NOOP, NOOP]],
  [protoGetter(ArrayBuffer, 'byteLength'), []],
  [protoGetter(GLOBAL_REF.SharedArrayBuffer, 'byteLength'), []],
  [protoGetter(DataView, 'byteLength'), []],
  [Boolean.prototype.valueOf, []],
  [Number.prototype.valueOf, []],
  [String.prototype.valueOf, []],
  [Symbol.prototype.valueOf, []],
  [protoMethod(GLOBAL_REF.BigInt, 'valueOf'), []],
  [OBJ_GET_PROTOTYPE_OF(new Map()[Symbol.iterator]()).next, []],
  [OBJ_GET_PROTOTYPE_OF(new Set()[Symbol.iterator]()).next, []],
  [OBJ_GET_PROTOTYPE_OF((function* () {})()).return, []],
];

const EXTRA_HOST_PROBES: BrandProbe[] = [
  [protoMethod(GLOBAL_REF.WeakRef, 'deref'), []],
  [protoMethod(GLOBAL_REF.FinalizationRegistry, 'unregister'), [WEAK_PROBE]],
  [protoGetter(GLOBAL_REF.DOMException, 'name'), []],
  [protoGetter(GLOBAL_REF.URL, 'href'), []],
  [protoMethod(GLOBAL_REF.URLSearchParams, 'has'), ['']],
  [protoGetter(GLOBAL_REF.AbortSignal, 'aborted'), []],
  [protoGetter(GLOBAL_REF.AbortController, 'signal'), []],
  [protoGetter(GLOBAL_REF.Blob, 'size'), []],
  [protoGetter(GLOBAL_REF.TextEncoder, 'encoding'), []],
  [protoGetter(GLOBAL_REF.TextDecoder, 'encoding'), []],
  [protoGetter(GLOBAL_REF.Event, 'type'), []],
  [
    protoMethod(GLOBAL_REF.EventTarget, 'removeEventListener'),
    ['__knolo_probe__', NOOP],
  ],
  [protoMethod(GLOBAL_REF.Headers, 'has'), ['x']],
  ...HEADERS_SYMBOL_PROBES,
  [protoMethod(GLOBAL_REF.FormData, 'has'), ['x']],
  [protoGetter(GLOBAL_REF.Response, 'status'), []],
  [protoGetter(GLOBAL_REF.Request, 'url'), []],
  [protoGetter(GLOBAL_REF.ReadableStream, 'locked'), []],
  [protoGetter(GLOBAL_REF.WritableStream, 'locked'), []],
  [protoGetter(GLOBAL_REF.TransformStream, 'readable'), []],
  [OBJ_GET_PROTOTYPE_OF([][Symbol.iterator]()).next, []],
  [OBJ_GET_PROTOTYPE_OF(''[Symbol.iterator]()).next, []],
  [OBJ_GET_PROTOTYPE_OF(''.matchAll(/a/g)).next, []],
  [intlProbe('DateTimeFormat'), []],
  [intlProbe('NumberFormat'), []],
  [intlProbe('Collator'), []],
  [intlProbe('PluralRules'), []],
  [intlProbe('RelativeTimeFormat'), []],
  [intlProbe('ListFormat'), []],
  [intlProbe('DisplayNames'), []],
  [intlProbe('Segmenter'), []],
  [intlProbe('Locale', 'baseName'), []],
];

const CLEARED_EXTRA_BRANDS = new WeakSet<object>();

function runProbes(value: object, probes: BrandProbe[]): boolean {
  for (let i = 0; i < probes.length; i += 1) {
    const [method, args] = probes[i];
    if (!method) continue;
    try {
      REFLECT_APPLY(method, value, args);
      return true;
    } catch {
      // not this built-in
    }
  }
  return false;
}

function runProbesWithoutStack(value: object, probes: BrandProbe[]): boolean {
  const limit = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
  if (!limit?.writable) return runProbes(value, probes);
  const target = Error as { stackTraceLimit?: unknown };
  target.stackTraceLimit = 0;
  try {
    return runProbes(value, probes);
  } finally {
    target.stackTraceLimit = limit.value;
  }
}

function hasBuiltinBrand(value: object): boolean {
  try {
    if (ARRAY_IS_ARRAY(value)) return true;
    if (ArrayBuffer.isView(value)) return true;
    if (value === RegExp.prototype) return true;
    if (value instanceof Error) return true;
    if (HAS_OWN(value, Symbol.toStringTag)) return true;
    for (let i = 0; i < OWN_BRAND_SYMBOLS.length; i += 1) {
      if (HAS_OWN(value, OWN_BRAND_SYMBOLS[i])) return true;
    }
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  if (HOST_UTIL_TYPES) {
    try {
      if (HOST_UTIL_TYPES.isPromise?.(value)) {
        try {
          REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
        } catch {
          // ignore
        }
        return true;
      }
      if (
        HOST_UTIL_TYPES.isNativeError?.(value) ||
        HOST_UTIL_TYPES.isDate?.(value) ||
        HOST_UTIL_TYPES.isRegExp?.(value) ||
        HOST_UTIL_TYPES.isMap?.(value) ||
        HOST_UTIL_TYPES.isSet?.(value) ||
        HOST_UTIL_TYPES.isWeakMap?.(value) ||
        HOST_UTIL_TYPES.isWeakSet?.(value) ||
        HOST_UTIL_TYPES.isAnyArrayBuffer?.(value) ||
        HOST_UTIL_TYPES.isArrayBufferView?.(value) ||
        HOST_UTIL_TYPES.isBoxedPrimitive?.(value) ||
        HOST_UTIL_TYPES.isArgumentsObject?.(value) ||
        HOST_UTIL_TYPES.isGeneratorObject?.(value) ||
        HOST_UTIL_TYPES.isMapIterator?.(value) ||
        HOST_UTIL_TYPES.isSetIterator?.(value) ||
        HOST_UTIL_TYPES.isExternal?.(value) ||
        HOST_UTIL_TYPES.isModuleNamespaceObject?.(value) ||
        HOST_UTIL_TYPES.isKeyObject?.(value) ||
        HOST_UTIL_TYPES.isCryptoKey?.(value)
      ) {
        return true;
      }
    } catch {
      return true;
    }
    const cacheable = HOST_UTIL_TYPES.isProxy?.(value) === false;
    if (cacheable && WEAK_SET_HAS.call(CLEARED_EXTRA_BRANDS, value)) {
      return false;
    }
    if (runProbesWithoutStack(value, EXTRA_HOST_PROBES)) return true;
    if (cacheable) WEAK_SET_ADD.call(CLEARED_EXTRA_BRANDS, value);
    return false;
  }
  return (
    runProbesWithoutStack(value, FALLBACK_JS_PROBES) ||
    runProbesWithoutStack(value, EXTRA_HOST_PROBES)
  );
}

function formatAuthorityValue(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'symbol') return value.toString();
  if (
    value === null ||
    value === undefined ||
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'bigint'
  ) {
    return String(value);
  }
  try {
    return REFLECT_APPLY(OBJ_TO_STRING, value, []);
  } catch {
    return '[object RevokedProxy]';
  }
}

function snapshotRow(
  raw: Record<string, unknown>
): Record<string, unknown> | null {
  try {
    const out: Record<string, unknown> = Object.create(null);
    for (const key of Object.keys(raw)) {
      const desc = Object.create(null) as PropertyDescriptor;
      desc.value = raw[key];
      desc.enumerable = true;
      desc.writable = true;
      desc.configurable = true;
      Object.defineProperty(out, key, desc);
    }
    return out;
  } catch {
    return null;
  }
}

export function validateModelProposals(input: {
  output: unknown;
  catalog?: EvidenceCatalog;
  domainPack?: DomainPackV1;
  model?: { id: string; version: string };
}):
  | { ok: true; run: CegProducerRun }
  | { ok: false; diagnostics: CegDiagnostic[] } {
  const diagnostics: CegDiagnostic[] = [];
  if (!isRecord(input)) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_PRODUCER_OUTPUT_INVALID',
          '',
          'Model output must be ceg-model-proposals-1.'
        ),
      ],
    };
  }
  let output: unknown;
  let catalog: EvidenceCatalog | undefined;
  let domainPack: DomainPackV1 | undefined;
  let inputModel: unknown;
  try {
    output = ownProp(input, 'output');
    catalog = ownProp(input, 'catalog') as EvidenceCatalog | undefined;
    domainPack = ownProp(input, 'domainPack') as DomainPackV1 | undefined;
    inputModel = ownProp(input, 'model');
  } catch {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_PRODUCER_OUTPUT_INVALID',
          '',
          'Model proposal input could not be read.'
        ),
      ],
    };
  }
  if (!isRecord(output)) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_PRODUCER_OUTPUT_INVALID',
          '',
          'Model output must be ceg-model-proposals-1.'
        ),
      ],
    };
  }
  const snappedOutput = snapshotRow(output);
  if (
    !snappedOutput ||
    ownProp(snappedOutput, 'format') !== CEG_MODEL_PROPOSALS_FORMAT
  ) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_PRODUCER_OUTPUT_INVALID',
          '',
          'Model output must be ceg-model-proposals-1.'
        ),
      ],
    };
  }
  const model =
    readModelIdentity(ownProp(snappedOutput, 'model')) ??
    readModelIdentity(inputModel);
  if (!model)
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_PRODUCER_OUTPUT_INVALID',
        'model',
        'Model output needs a model id and version.'
      )
    );
  const concepts = arrayOf(
    ownProp(snappedOutput, 'concepts'),
    'concepts',
    diagnostics
  );
  const relations = arrayOf(
    ownProp(snappedOutput, 'relations'),
    'relations',
    diagnostics
  );
  const bindings = arrayOf(
    ownProp(snappedOutput, 'bindings'),
    'bindings',
    diagnostics
  );
  const rawAliases = ownProp(snappedOutput, 'aliases');
  const aliasesIn = arrayOf(
    rawAliases === undefined ? [] : rawAliases,
    'aliases',
    diagnostics
  );
  if (
    diagnostics.some((item) => item.severity === 'error') ||
    !model ||
    !concepts ||
    !relations ||
    !bindings ||
    !aliasesIn
  ) {
    return { ok: false, diagnostics: sortDiagnostics(diagnostics) };
  }
  const vocabulary = new Set(domainPack?.relations ?? []);
  const knownConcepts = new Set<string>();
  const proposals: CegProposal[] = [];
  const observations: CegObservation[] = [];
  const aliases: CegAliasProposal[] = [];
  for (let index = 0; index < concepts.length; index += 1) {
    const item = concepts[index];
    const name = readString(item, 'name');
    const evidenceId = readString(item, 'evidenceId');
    if (!name || !evidenceId) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_PRODUCER_UNGROUNDED',
          `concepts[${index}]`,
          'A model concept needs a name and an evidence id.'
        )
      );
      continue;
    }
    if (isReservedObjectKey(name) || isReservedObjectKey(evidenceId)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_PRODUCER_OUTPUT_INVALID',
          `concepts[${index}]`,
          'Model concept identifiers must not use reserved keys.'
        )
      );
      continue;
    }
    const ground = grounded(
      evidenceId,
      item,
      catalog,
      diagnostics,
      `concepts[${index}]`
    );
    if (!ground.ok) continue;
    knownConcepts.add(name);
    const observation = observe(
      evidenceId,
      ground.span,
      ground.excerpt,
      `model.concept.${name}`
    );
    observations.push(observation);
    proposals.push(
      propose({ concepts: { [name]: {} } }, observation, evidenceId, undefined)
    );
  }
  for (let index = 0; index < relations.length; index += 1) {
    const item = relations[index];
    const from = readString(item, 'from');
    const type = readString(item, 'type');
    const to = readString(item, 'to');
    const evidenceId = readString(item, 'evidenceId');
    if (!from || !type || !to || !evidenceId) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_PRODUCER_UNGROUNDED',
          `relations[${index}]`,
          'A model relation needs endpoints, a type, and an evidence id.'
        )
      );
      continue;
    }
    if (
      isReservedObjectKey(from) ||
      isReservedObjectKey(to) ||
      isReservedObjectKey(evidenceId)
    ) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_PRODUCER_OUTPUT_INVALID',
          `relations[${index}]`,
          'Model relation identifiers must not use reserved keys.'
        )
      );
      continue;
    }
    if (domainPack && !vocabulary.has(type)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_PRODUCER_RELATION_UNKNOWN',
          `relations[${index}]`,
          `Relation "${type}" is outside the domain vocabulary.`
        )
      );
      continue;
    }
    const ground = grounded(
      evidenceId,
      item,
      catalog,
      diagnostics,
      `relations[${index}]`
    );
    if (!ground.ok) continue;
    knownConcepts.add(from);
    knownConcepts.add(to);
    const observation = observe(
      evidenceId,
      ground.span,
      ground.excerpt,
      `model.relation.${from}.${type}.${to}`
    );
    observations.push(observation);
    proposals.push(
      propose(
        {
          concepts: { [from]: {}, [to]: {} },
          relations: [{ from, type, to }],
          evidence: { [evidenceId]: { objectId: evidenceId } },
        },
        observation,
        evidenceId,
        confidenceOf(item)
      )
    );
  }
  for (let index = 0; index < bindings.length; index += 1) {
    const item = bindings[index];
    const concept = readString(item, 'concept');
    const evidenceId = readString(item, 'evidenceId');
    const requirements = stringList(item, 'requirements');
    if (!concept || !evidenceId || !requirements) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_PRODUCER_UNGROUNDED',
          `bindings[${index}]`,
          'A model binding needs a concept, evidence id, and requirements.'
        )
      );
      continue;
    }
    if (isReservedObjectKey(concept) || isReservedObjectKey(evidenceId)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_PRODUCER_OUTPUT_INVALID',
          `bindings[${index}]`,
          'Model binding identifiers must not use reserved keys.'
        )
      );
      continue;
    }
    const ground = grounded(
      evidenceId,
      item,
      catalog,
      diagnostics,
      `bindings[${index}]`
    );
    if (!ground.ok) continue;
    const binding: {
      concept: string;
      evidence: string;
      requirements: string[];
      validFrom?: string;
      validUntil?: string;
    } = {
      concept,
      evidence: evidenceId,
      requirements,
    };
    const quote = ground.excerpt;
    const rawValidFrom = ownProp(item, 'validFrom');
    if (typeof rawValidFrom === 'string') {
      if (!isRealDate(rawValidFrom) || !quote.includes(rawValidFrom)) {
        diagnostics.push(
          diagnostic(
            'warning',
            'CEG_PRODUCER_INCOMPLETE_REFERENCE',
            `bindings[${index}].validFrom`,
            'A model date was not present in the quoted evidence.'
          )
        );
      } else binding.validFrom = rawValidFrom;
    }
    const rawValidUntil = ownProp(item, 'validUntil');
    if (typeof rawValidUntil === 'string') {
      if (!isRealDate(rawValidUntil) || !quote.includes(rawValidUntil)) {
        diagnostics.push(
          diagnostic(
            'warning',
            'CEG_PRODUCER_INCOMPLETE_REFERENCE',
            `bindings[${index}].validUntil`,
            'A model date was not present in the quoted evidence.'
          )
        );
      } else binding.validUntil = rawValidUntil;
    }
    const rawAuthority = ownProp(item, 'authority');
    if (rawAuthority !== undefined) {
      const authorityText = formatAuthorityValue(rawAuthority);
      if (!quote.includes(authorityText)) {
        diagnostics.push(
          diagnostic(
            'warning',
            'CEG_PRODUCER_AUTHORITY_UNGROUNDED',
            `bindings[${index}].authority`,
            'Model authority was not copied. It is not evidence authority.'
          )
        );
      }
    }
    const observation = observe(
      evidenceId,
      ground.span,
      ground.excerpt,
      `model.binding.${concept}`
    );
    observations.push(observation);
    proposals.push(
      propose(
        {
          concepts: { [concept]: {} },
          evidence: { [evidenceId]: { objectId: evidenceId } },
          bindings: [binding],
          requirements,
        },
        observation,
        evidenceId,
        confidenceOf(item)
      )
    );
  }
  for (let index = 0; index < aliasesIn.length; index += 1) {
    const item = aliasesIn[index];
    const phrase = readString(item, 'phrase');
    const concept = readString(item, 'concept');
    if (!phrase || !concept) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_PRODUCER_OUTPUT_INVALID',
          `aliases[${index}]`,
          'An alias proposal needs a phrase and a concept.'
        )
      );
      continue;
    }
    const alias: CegAliasProposal = { phrase, concept };
    const evidenceId = readString(item, 'evidenceId');
    if (evidenceId) alias.evidenceId = evidenceId;
    aliases.push(alias);
  }
  if (diagnostics.some((item) => item.severity === 'error'))
    return { ok: false, diagnostics: sortDiagnostics(diagnostics) };
  const root = domainPack ? domainPackRoot(domainPack) : undefined;
  const configRoot = producerConfigRoot({
    producerId: MODEL_PRODUCER_ID,
    producerVersion: MODEL_PRODUCER_VERSION,
    limits: {
      autoAcceptModelOutput: false,
      modelId: model.id,
      modelVersion: model.version,
    },
  });
  const image = catalog
    ? {
        stateRoot: catalog.stateRoot,
        objectRoot: catalog.objectRoot,
        commitDigest: catalog.commitDigest,
        knowledgeRoot: catalog.knowledgeRoot,
      }
    : undefined;
  const run: CegProducerRun = {
    format: CEG_PRODUCER_RUN_FORMAT,
    producer: { id: MODEL_PRODUCER_ID, version: MODEL_PRODUCER_VERSION },
    fragment: emptySource(),
    diagnostics: sortDiagnostics(diagnostics),
    observations: observations.sort((left, right) =>
      compareText(left.id, right.id)
    ),
    proposals: proposals.sort((left, right) => compareText(left.id, right.id)),
    aliases,
    provenance: {
      producerId: MODEL_PRODUCER_ID,
      producerVersion: MODEL_PRODUCER_VERSION,
      ...packProvenance(domainPack, root),
      ...(image ? { image } : {}),
      configRoot,
      inputRoot: producerInputRoot({ configRoot, domainPackRoot: root, image }),
    },
  };
  return { ok: true, run: canonicalRun(run) };
}

function readModelIdentity(
  raw: unknown
): { id: string; version: string } | null {
  if (!isRecord(raw)) return null;
  try {
    const id = ownProp(raw, 'id');
    const version = ownProp(raw, 'version');
    if (
      typeof id !== 'string' ||
      id.length === 0 ||
      typeof version !== 'string' ||
      version.length === 0
    ) {
      return null;
    }
    return { id, version };
  } catch {
    return null;
  }
}

function propose(
  fragment: CegProposal['fragment'],
  observation: CegObservation,
  evidenceId: string,
  confidence: number | undefined
): CegProposal {
  const proposal: CegProposal = {
    id: '',
    state: 'PROPOSED',
    producerId: MODEL_PRODUCER_ID,
    producerVersion: MODEL_PRODUCER_VERSION,
    ruleId: observation.ruleId,
    evidenceId,
    observationId: observation.id,
    fragment,
  };
  if (confidence !== undefined) proposal.confidence = confidence;
  proposal.id = proposalId(proposal);
  return proposal;
}

function observe(
  evidenceId: string,
  span: { start: number; end: number } | null,
  excerpt: string,
  ruleId: string
): CegObservation {
  const observation: CegObservation = {
    id: '',
    evidenceId,
    producerId: MODEL_PRODUCER_ID,
    producerVersion: MODEL_PRODUCER_VERSION,
    ruleId,
    textDigest: textDigestOf(excerpt),
    excerpt,
    proposedConcepts: [],
    proposedRelations: [],
  };
  if (span) observation.span = span;
  observation.id = observationId(observation);
  return observation;
}

function grounded(
  evidenceId: string,
  item: Record<string, unknown>,
  catalog: EvidenceCatalog | undefined,
  diagnostics: CegDiagnostic[],
  path: string
):
  | { ok: true; span: { start: number; end: number } | null; excerpt: string }
  | { ok: false } {
  const rawSpan = ownProp(item, 'span');
  const span = rawSpan === undefined ? null : parseSpan(rawSpan);
  if (rawSpan !== undefined && !span) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_PRODUCER_OUTPUT_INVALID',
        path,
        'The evidence span must have non-negative integer start and end offsets with start <= end.'
      )
    );
    return { ok: false };
  }
  const rawQuote = ownProp(item, 'quote');
  if (rawQuote !== undefined && typeof rawQuote !== 'string') {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_PRODUCER_OUTPUT_INVALID',
        path,
        'quote must be a string when supplied.'
      )
    );
    return { ok: false };
  }
  const rawDigest = ownProp(item, 'quoteDigest');
  if (!catalog) {
    if (
      span &&
      typeof rawQuote === 'string' &&
      span.end - span.start !== rawQuote.length
    ) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_PRODUCER_OUTPUT_INVALID',
          path,
          'The quoted evidence does not match the span.'
        )
      );
      return { ok: false };
    }
    if (
      rawDigest !== undefined &&
      (typeof rawQuote !== 'string' || rawDigest !== textDigestOf(rawQuote))
    ) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_PRODUCER_OUTPUT_INVALID',
          path,
          'quoteDigest does not match the quote.'
        )
      );
      return { ok: false };
    }
    return {
      ok: true,
      span,
      excerpt: typeof rawQuote === 'string' ? rawQuote : '',
    };
  }
  const object = catalog.objects.find(
    (candidate) => candidate.id === evidenceId
  );
  if (!object) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_EVIDENCE_NOT_FOUND',
        path,
        'Model output names evidence that is not in the image.'
      )
    );
    return { ok: false };
  }
  if (
    span &&
    (span.start < 0 || span.end < span.start || span.end > object.text.length)
  ) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_PRODUCER_OUTPUT_INVALID',
        path,
        'The evidence span does not fit the object text.'
      )
    );
    return { ok: false };
  }
  const slice = span ? object.text.slice(span.start, span.end) : undefined;
  if (typeof rawQuote === 'string') {
    if (slice !== undefined && slice !== rawQuote) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_PRODUCER_OUTPUT_INVALID',
          path,
          'The quoted evidence does not match the span.'
        )
      );
      return { ok: false };
    }
    if (slice === undefined && !object.text.includes(rawQuote)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_PRODUCER_UNGROUNDED',
          path,
          'The quote was not found in the evidence text.'
        )
      );
      return { ok: false };
    }
  }
  if (rawDigest !== undefined) {
    const digestSource = typeof rawQuote === 'string' ? rawQuote : slice;
    if (
      digestSource === undefined ||
      rawDigest !== textDigestOf(digestSource)
    ) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_PRODUCER_OUTPUT_INVALID',
          path,
          'quoteDigest does not match the quote.'
        )
      );
      return { ok: false };
    }
  }
  const excerpt = typeof rawQuote === 'string' ? rawQuote : (slice ?? '');
  return { ok: true, span, excerpt };
}

function parseSpan(span: unknown): { start: number; end: number } | null {
  if (!isRecord(span)) return null;
  try {
    const start = ownProp(span, 'start');
    const end = ownProp(span, 'end');
    if (typeof start !== 'number' || typeof end !== 'number') return null;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) {
      return null;
    }
    const normStart = Object.is(start, -0) ? 0 : start;
    const normEnd = Object.is(end, -0) ? 0 : end;
    if (normStart < 0 || normEnd < normStart) return null;
    return { start: normStart, end: normEnd };
  } catch {
    return null;
  }
}

function confidenceOf(item: Record<string, unknown>): number | undefined {
  const confidence = ownProp(item, 'confidence');
  if (typeof confidence !== 'number' || !Number.isFinite(confidence))
    return undefined;
  return Object.is(confidence, -0) ? 0 : confidence;
}

function arrayOf(
  value: unknown,
  path: string,
  diagnostics: CegDiagnostic[]
): Array<Record<string, unknown>> | null {
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(value);
  } catch {
    isArr = false;
  }
  if (!isArr) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_PRODUCER_OUTPUT_INVALID',
        path,
        `${path} must be an array.`
      )
    );
    return null;
  }
  const arr = value as unknown[];
  const rows: Array<Record<string, unknown>> = [];
  try {
    const len = arr.length;
    if (
      typeof len !== 'number' ||
      !Number.isSafeInteger(len) ||
      len < 0 ||
      Object.is(len, -0)
    ) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_PRODUCER_OUTPUT_INVALID',
          path,
          `${path} length is invalid.`
        )
      );
      return null;
    }
    if (
      len > 0 &&
      (!HAS_OWN(arr, 0) ||
        !HAS_OWN(arr, len - 1) ||
        (len > 2 && !HAS_OWN(arr, len >>> 1)))
    ) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_PRODUCER_OUTPUT_INVALID',
          path,
          `${path} must not be sparse.`
        )
      );
      return null;
    }
    for (let index = 0; index < len; index += 1) {
      if (!HAS_OWN(arr, index)) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_PRODUCER_OUTPUT_INVALID',
            path,
            `${path} must not be sparse.`
          )
        );
        return null;
      }
      const item = arr[index];
      if (!Object.is(arr.length, len)) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_PRODUCER_OUTPUT_INVALID',
            path,
            `${path} length mutated during traversal.`
          )
        );
        return null;
      }
      if (!isRecord(item)) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_PRODUCER_OUTPUT_INVALID',
            `${path}[${index}]`,
            'Expected an object.'
          )
        );
        continue;
      }
      const snapped = snapshotRow(item);
      if (!snapped) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_PRODUCER_OUTPUT_INVALID',
            `${path}[${index}]`,
            'Could not read proposal entry.'
          )
        );
        continue;
      }
      rows.push(snapped);
    }
    if (!Object.is(arr.length, len)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_PRODUCER_OUTPUT_INVALID',
          path,
          `${path} length mutated during traversal.`
        )
      );
      return null;
    }
  } catch {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_PRODUCER_OUTPUT_INVALID',
        path,
        `${path} could not be read.`
      )
    );
    return null;
  }
  return rows;
}

function ownProp(record: Record<string, unknown>, key: string): unknown {
  return HAS_OWN(record, key) ? record[key] : undefined;
}

function readString(
  item: Record<string, unknown> | null,
  key: string
): string | null {
  if (!item) return null;
  const value = ownProp(item, key);
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function stringList(
  item: Record<string, unknown> | null,
  key: string
): string[] | null {
  if (!item) return null;
  const raw = ownProp(item, key);
  try {
    if (!ARRAY_IS_ARRAY(raw)) return null;
    const len = raw.length;
    if (
      typeof len !== 'number' ||
      !Number.isSafeInteger(len) ||
      len < 0 ||
      Object.is(len, -0)
    )
      return null;
    if (
      len > 0 &&
      (!HAS_OWN(raw, 0) ||
        !HAS_OWN(raw, len - 1) ||
        (len > 2 && !HAS_OWN(raw, len >>> 1)))
    )
      return null;
    const values: string[] = [];
    for (let i = 0; i < len; i += 1) {
      if (!HAS_OWN(raw, i)) return null;
      const value = raw[i];
      if (!Object.is(raw.length, len)) return null;
      if (typeof value !== 'string' || value.length === 0) return null;
      values.push(value);
    }
    if (!Object.is(raw.length, len)) return null;
    return values;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  if (hasBuiltinBrand(value)) return false;
  try {
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}
