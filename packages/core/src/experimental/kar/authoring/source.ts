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

const REFLECT_APPLY = Reflect.apply;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const ARRAY_BUFFER_IS_VIEW = ArrayBuffer.isView;
const NOOP = (): void => {};
const WEAK_PROBE: object = {};

type NodeUtilTypes = {
  isNativeError?(value: unknown): boolean;
  isDate?(value: unknown): boolean;
  isRegExp?(value: unknown): boolean;
  isMap?(value: unknown): boolean;
  isSet?(value: unknown): boolean;
  isPromise?(value: unknown): boolean;
  isWeakMap?(value: unknown): boolean;
  isWeakSet?(value: unknown): boolean;
  isBoxedPrimitive?(value: unknown): boolean;
  isAnyArrayBuffer?(value: unknown): boolean;
  isArrayBufferView?(value: unknown): boolean;
  isArgumentsObject?(value: unknown): boolean;
  isGeneratorObject?(value: unknown): boolean;
  isMapIterator?(value: unknown): boolean;
  isSetIterator?(value: unknown): boolean;
  isModuleNamespaceObject?(value: unknown): boolean;
  isExternal?(value: unknown): boolean;
  isKeyObject?(value: unknown): boolean;
  isCryptoKey?(value: unknown): boolean;
  isProxy?(value: unknown): boolean;
};

const NODE_UTIL_TYPES: NodeUtilTypes | undefined = (() => {
  try {
    const proc = (
      globalThis as {
        process?: { getBuiltinModule?: (id: string) => unknown };
      }
    ).process;
    if (typeof proc?.getBuiltinModule === 'function') {
      const mod = proc.getBuiltinModule('node:util') as
        { types?: NodeUtilTypes } | undefined;
      return mod?.types;
    }
  } catch {
    /* non-Node runtime */
  }
  return undefined;
})();

const TYPED_ARRAY_PROTO = OBJ_GET_PROTO(Uint8Array.prototype);
const typedArrayTagGetter = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const arrayBufferByteLengthGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const sharedArrayBufferByteLength =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const dataViewByteLengthGetter = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const mapSizeGetter = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const setSizeGetter = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const dateValueOf = Date.prototype.valueOf;
const regExpSourceGetter = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const weakMapHas = WeakMap.prototype.has;
const weakSetHas = WeakSet.prototype.has;
const promiseThen = Promise.prototype.then;
const numberValueOf = Number.prototype.valueOf;
const stringValueOf = String.prototype.valueOf;
const booleanValueOf = Boolean.prototype.valueOf;
const symbolValueOf = Symbol.prototype.valueOf;
const bigIntValueOf =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const weakRefDeref =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const finalizationUnregister =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const urlspToString =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.toString
    : undefined;
const eventTargetRemoveListener =
  typeof EventTarget === 'function'
    ? EventTarget.prototype.removeEventListener
    : undefined;
const INSTANCE_BRAND_SYMBOLS: readonly symbol[] = (() => {
  const syms = new Set<symbol>();
  const factories: Array<() => object | undefined> = [
    () => (typeof EventTarget === 'function' ? new EventTarget() : undefined),
    () => (typeof Headers === 'function' ? new Headers() : undefined),
    () => (typeof FormData === 'function' ? new FormData() : undefined),
    () => (typeof Response === 'function' ? new Response() : undefined),
    () =>
      typeof Request === 'function'
        ? new Request('https://example.invalid')
        : undefined,
  ];
  for (const make of factories) {
    try {
      const inst = make();
      if (inst && typeof inst === 'object') {
        for (const sym of Object.getOwnPropertySymbols(inst)) {
          syms.add(sym);
        }
      }
    } catch {
      /* ctor unavailable in this runtime */
    }
  }
  return [...syms];
})();
const arrayIterNext = OBJ_GET_PROTO([][Symbol.iterator]()).next;
const stringIterNext = OBJ_GET_PROTO(''[Symbol.iterator]()).next;
const regexpStrIterNext = OBJ_GET_PROTO(''.matchAll(/a/g)).next;
const mapIterNext = OBJ_GET_PROTO(new Map()[Symbol.iterator]()).next;
const setIterNext = OBJ_GET_PROTO(new Set()[Symbol.iterator]()).next;
const genReturn = OBJ_GET_PROTO((function* () {})()).return;

function protoGetter(
  ctorName: string,
  prop: string
): ((this: unknown) => unknown) | undefined {
  const ctor = (globalThis as Record<string, unknown>)[ctorName];
  if (typeof ctor !== 'function') return undefined;
  const proto = (ctor as { prototype?: unknown }).prototype;
  if (!proto || typeof proto !== 'object') return undefined;
  return Object.getOwnPropertyDescriptor(proto, prop)?.get;
}

function protoMethod(
  ctorName: string,
  method: string
): ((...args: never[]) => unknown) | undefined {
  const ctor = (globalThis as Record<string, unknown>)[ctorName];
  if (typeof ctor !== 'function') return undefined;
  const proto = (ctor as { prototype?: Record<string, unknown> }).prototype;
  if (!proto || typeof proto !== 'object') return undefined;
  const fn = proto[method];
  return typeof fn === 'function'
    ? (fn as (...args: never[]) => unknown)
    : undefined;
}

function protoSymbolGetters(
  ctorName: string
): Array<readonly [(...args: never[]) => unknown, readonly unknown[]]> {
  const ctor = (globalThis as Record<string, unknown>)[ctorName];
  if (typeof ctor !== 'function') return [];
  const proto = (ctor as { prototype?: unknown }).prototype;
  if (!proto || typeof proto !== 'object') return [];
  const out: Array<
    readonly [(...args: never[]) => unknown, readonly unknown[]]
  > = [];
  for (const sym of Object.getOwnPropertySymbols(proto)) {
    const getter = Object.getOwnPropertyDescriptor(proto, sym)?.get;
    if (typeof getter === 'function') {
      out.push([getter as (...args: never[]) => unknown, []]);
    }
  }
  return out;
}

function intlMethod(
  ctorName: string,
  method: string
): ((this: unknown) => unknown) | undefined {
  if (typeof Intl !== 'object' || Intl === null) return undefined;
  const ctor = (Intl as unknown as Record<string, unknown>)[ctorName];
  if (typeof ctor !== 'function') return undefined;
  const proto = (ctor as { prototype?: Record<string, unknown> }).prototype;
  if (!proto || typeof proto !== 'object') return undefined;
  const fn = proto[method];
  return typeof fn === 'function'
    ? (fn as (this: unknown) => unknown)
    : undefined;
}

function intlGetter(
  ctorName: string,
  prop: string
): ((this: unknown) => unknown) | undefined {
  if (typeof Intl !== 'object' || Intl === null) return undefined;
  const ctor = (Intl as unknown as Record<string, unknown>)[ctorName];
  if (typeof ctor !== 'function') return undefined;
  const proto = (ctor as { prototype?: unknown }).prototype;
  if (!proto || typeof proto !== 'object') return undefined;
  return Object.getOwnPropertyDescriptor(proto, prop)?.get;
}

const FALLBACK_BRAND_PROBES: ReadonlyArray<
  readonly [((...args: never[]) => unknown) | undefined, readonly unknown[]]
> = [
  [dateValueOf, []],
  [regExpSourceGetter, []],
  [mapSizeGetter, []],
  [setSizeGetter, []],
  [arrayBufferByteLengthGetter, []],
  [sharedArrayBufferByteLength, []],
  [dataViewByteLengthGetter, []],
  [weakMapHas, [WEAK_PROBE]],
  [weakSetHas, [WEAK_PROBE]],
  [numberValueOf, []],
  [stringValueOf, []],
  [booleanValueOf, []],
  [symbolValueOf, []],
  [bigIntValueOf, []],
  [mapIterNext, []],
  [setIterNext, []],
  [genReturn, []],
];

const EXTRA_BRAND_PROBES: ReadonlyArray<
  readonly [((...args: never[]) => unknown) | undefined, readonly unknown[]]
> = [
  [arrayIterNext, []],
  [stringIterNext, []],
  [regexpStrIterNext, []],
  [weakRefDeref, []],
  [finalizationUnregister, [WEAK_PROBE]],
  [urlspToString, []],
  [protoGetter('URL', 'href'), []],
  [protoGetter('DOMException', 'name'), []],
  [protoMethod('Headers', 'has'), ['x']],
  ...protoSymbolGetters('Headers'),
  [protoMethod('FormData', 'has'), ['x']],
  ...protoSymbolGetters('FormData'),
  [protoGetter('Response', 'status'), []],
  ...protoSymbolGetters('Response'),
  [protoGetter('Request', 'url'), []],
  ...protoSymbolGetters('Request'),
  [protoGetter('AbortController', 'signal'), []],
  [protoGetter('AbortSignal', 'aborted'), []],
  [protoGetter('Event', 'type'), []],
  [protoGetter('ReadableStream', 'locked'), []],
  [protoGetter('WritableStream', 'locked'), []],
  [protoGetter('TransformStream', 'readable'), []],
  [protoGetter('Blob', 'size'), []],
  [protoGetter('TextEncoder', 'encoding'), []],
  [protoGetter('TextDecoder', 'encoding'), []],
  [intlMethod('DateTimeFormat', 'resolvedOptions'), []],
  [intlMethod('NumberFormat', 'resolvedOptions'), []],
  [intlMethod('Collator', 'resolvedOptions'), []],
  [intlMethod('PluralRules', 'resolvedOptions'), []],
  [intlMethod('RelativeTimeFormat', 'resolvedOptions'), []],
  [intlMethod('ListFormat', 'resolvedOptions'), []],
  [intlMethod('Segmenter', 'resolvedOptions'), []],
  [intlMethod('DisplayNames', 'resolvedOptions'), []],
  [intlGetter('Locale', 'baseName'), []],
  [eventTargetRemoveListener, ['__knolo_probe__', NOOP]],
];

const SLOT_CLEARED_OBJECTS = new WeakSet<object>();
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_SET_ADD = WeakSet.prototype.add;

function runWithZeroStackTrace<T>(fn: () => T): T {
  let saved: unknown;
  let changed = false;
  try {
    const desc = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
    if (
      desc &&
      REFLECT_APPLY(HAS_OWN, desc, ['value']) &&
      REFLECT_APPLY(HAS_OWN, desc, ['writable']) &&
      desc.writable === true
    ) {
      saved = desc.value;
      if (saved !== 0) {
        (Error as { stackTraceLimit?: unknown }).stackTraceLimit = 0;
        changed = true;
      }
    }
  } catch {
    /* non-writable/frozen Error.stackTraceLimit */
  }
  try {
    return fn();
  } finally {
    if (changed) {
      try {
        (Error as { stackTraceLimit?: unknown }).stackTraceLimit = saved;
      } catch {
        /* ignore */
      }
    }
  }
}

function handlePromiseRejection(value: object): void {
  try {
    const derived = REFLECT_APPLY(promiseThen, value, [NOOP, NOOP]) as
      Promise<unknown> | undefined;
    if (derived && typeof derived.catch === 'function') {
      derived.catch(NOOP);
    }
  } catch {
    /* not a native Promise */
  }
}

function hasOwn(value: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(HAS_OWN, value, [key]);
}

function defineOwnField(
  target: object,
  key: PropertyKey,
  value: unknown
): void {
  const descriptor = Object.create(null) as PropertyDescriptor;
  descriptor.value = value;
  descriptor.enumerable = true;
  descriptor.writable = true;
  descriptor.configurable = true;
  Object.defineProperty(target, key, descriptor);
}

function hasFallbackExoticBrand(value: object): boolean {
  try {
    if (value instanceof Error) return true;
  } catch {
    return true;
  }
  if (typedArrayTagGetter) {
    try {
      if (REFLECT_APPLY(typedArrayTagGetter, value, []) !== undefined) {
        return true;
      }
    } catch {
      /* not a TypedArray */
    }
  }
  try {
    const derived = REFLECT_APPLY(promiseThen, value, [NOOP, NOOP]) as
      Promise<unknown> | undefined;
    if (derived && typeof derived.catch === 'function') {
      derived.catch(NOOP);
    }
    return true;
  } catch {
    /* not a Promise */
  }
  for (const [probe, args] of FALLBACK_BRAND_PROBES) {
    if (!probe) continue;
    try {
      REFLECT_APPLY(probe, value, args as unknown[]);
      return true;
    } catch {
      /* not this exotic brand */
    }
  }
  return false;
}

function hasBuiltinBrand(value: object): boolean {
  try {
    if (ARRAY_BUFFER_IS_VIEW(value)) return true;
    if (hasOwn(value, Symbol.toStringTag) || Symbol.toStringTag in value) {
      return true;
    }
    for (const sym of INSTANCE_BRAND_SYMBOLS) {
      if (hasOwn(value, sym)) return true;
    }
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }

  let canCache = false;
  if (NODE_UTIL_TYPES !== undefined) {
    try {
      if (NODE_UTIL_TYPES.isPromise?.(value)) {
        handlePromiseRejection(value);
        return true;
      }
      if (
        NODE_UTIL_TYPES.isNativeError?.(value) ||
        NODE_UTIL_TYPES.isDate?.(value) ||
        NODE_UTIL_TYPES.isRegExp?.(value) ||
        NODE_UTIL_TYPES.isMap?.(value) ||
        NODE_UTIL_TYPES.isSet?.(value) ||
        NODE_UTIL_TYPES.isWeakMap?.(value) ||
        NODE_UTIL_TYPES.isWeakSet?.(value) ||
        NODE_UTIL_TYPES.isBoxedPrimitive?.(value) ||
        NODE_UTIL_TYPES.isAnyArrayBuffer?.(value) ||
        NODE_UTIL_TYPES.isArrayBufferView?.(value) ||
        NODE_UTIL_TYPES.isArgumentsObject?.(value) ||
        NODE_UTIL_TYPES.isGeneratorObject?.(value) ||
        NODE_UTIL_TYPES.isMapIterator?.(value) ||
        NODE_UTIL_TYPES.isSetIterator?.(value) ||
        NODE_UTIL_TYPES.isModuleNamespaceObject?.(value) ||
        NODE_UTIL_TYPES.isExternal?.(value) ||
        NODE_UTIL_TYPES.isKeyObject?.(value) ||
        NODE_UTIL_TYPES.isCryptoKey?.(value)
      ) {
        return true;
      }
      canCache = NODE_UTIL_TYPES.isProxy?.(value) === false;
    } catch {
      return true;
    }
  }

  if (canCache && REFLECT_APPLY(WEAK_SET_HAS, SLOT_CLEARED_OBJECTS, [value])) {
    return false;
  }

  const exotic = runWithZeroStackTrace(() => {
    if (NODE_UTIL_TYPES === undefined && hasFallbackExoticBrand(value)) {
      return true;
    }
    for (const [probe, args] of EXTRA_BRAND_PROBES) {
      if (!probe) continue;
      try {
        REFLECT_APPLY(probe, value, args as unknown[]);
        return true;
      } catch {
        /* not this exotic brand */
      }
    }
    return false;
  });

  if (exotic) return true;
  if (canCache) {
    REFLECT_APPLY(WEAK_SET_ADD, SLOT_CLEARED_OBJECTS, [value]);
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTO(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

function readOwnField(record: Record<string, unknown>, key: string): unknown {
  return hasOwn(record, key) ? record[key] : undefined;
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
    if (len > 0 && (!hasOwn(arr, 0) || !hasOwn(arr, len - 1))) {
      return { ok: false };
    }
    const items: unknown[] = [];
    for (let i = 0; i < len; i += 1) {
      if (!Object.is(arr.length, len)) return { ok: false };
      if (!hasOwn(arr, i)) return { ok: false };
      items.push(arr[i]);
      if (!Object.is(arr.length, len)) return { ok: false };
    }
    if (!Object.is(arr.length, len)) return { ok: false };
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
      defineOwnField(meta, key, readOwnField(rawMeta, key));
    }
    return { meta };
  }
  const copy: Record<string, unknown> = {};
  for (const key of Object.keys(selector)) {
    defineOwnField(copy, key, readOwnField(selector, key));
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
      if (hasOwn(concepts, name)) {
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
      if (hasOwn(evidence, alias)) {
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
      if (hasOwn(concepts, entry.name)) {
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
      if (hasOwn(evidence, entry.alias)) {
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
  if (hasOwn(source.evidence, alias)) {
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
            if (hasOwn(source.concepts, name)) {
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
            if (hasOwn(source.evidence, alias)) {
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
