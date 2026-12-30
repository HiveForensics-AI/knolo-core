import type { KnowledgeObjectV1 } from '../../../knowledge_image_v5.js';
import {
  projectKnowledgeImage,
  openKarImage,
  type KarImageInput,
} from '../v5.js';
import { KarError } from '../types.js';
import { diagnostic, type CegDiagnostic } from './diagnostics.js';
import type { CegEvidenceSelector } from './model.js';

export type EvidenceObject = {
  id: string;
  kind: string;
  source?: string;
  namespace?: string;
  locator?: string;
  meta: Record<string, string>;
  text: string;
};

export type EvidenceCatalog = {
  objects: EvidenceObject[];
  stateRoot: string;
  objectRoot: string;
  commitDigest: string;
  knowledgeRoot: string;
};

export function openEvidenceCatalog(
  image: KarImageInput
):
  | { ok: true; catalog: EvidenceCatalog }
  | { ok: false; diagnostics: CegDiagnostic[] } {
  try {
    const mounted = openKarImage(image);
    const projected = projectKnowledgeImage(mounted);
    const objects = mounted.objects.map((object) =>
      toEvidenceObject(object, projected.objects.get(object.id)?.text ?? '')
    );
    return {
      ok: true,
      catalog: {
        objects,
        stateRoot: projected.stateRoot,
        objectRoot: projected.objectRoot,
        commitDigest: projected.commitDigest,
        knowledgeRoot: projected.knowledgeRoot,
      },
    };
  } catch (error) {
    let message = 'Image rejected.';
    let code = 'KAR_IMAGE_REJECTED';
    try {
      if (error instanceof KarError) {
        const errMessage = error.message;
        const errCode = error.code;
        if (typeof errMessage === 'string') message = errMessage;
        if (typeof errCode === 'string') code = errCode;
      } else if (error instanceof Error) {
        const errMessage = error.message;
        if (typeof errMessage === 'string') message = errMessage;
      }
    } catch {
      message = 'Image rejected.';
      code = 'KAR_IMAGE_REJECTED';
    }
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          code === 'KAR_IMAGE_REJECTED' ? 'CEG_IMAGE_REJECTED' : code,
          'image',
          message
        ),
      ],
    };
  }
}

type NormalizedSelector =
  | { strategy: 'objectId'; objectId: string }
  | { strategy: 'locator'; locator: string }
  | { strategy: 'source'; source: string; namespace?: string }
  | { strategy: 'meta'; entries: Array<[string, string]> };

function evidenceNotFound(path: string): {
  ok: false;
  diagnostic: CegDiagnostic;
} {
  return {
    ok: false,
    diagnostic: diagnostic(
      'error',
      'CEG_EVIDENCE_NOT_FOUND',
      path,
      'No Knowledge Image object matches this evidence selector.'
    ),
  };
}

function normalizeSelector(selector: unknown): NormalizedSelector | null {
  if (!isPlainRecord(selector)) return null;
  try {
    const snapshot: Record<string, unknown> = Object.create(null);
    for (const key of Object.keys(selector)) {
      const value = selector[key];
      if (value !== undefined && !ALLOWED_SELECTOR_KEYS.has(key)) return null;
      snapshot[key] = value;
    }
    let chosen: (typeof SELECTOR_STRATEGIES)[number] | null = null;
    for (const strategy of SELECTOR_STRATEGIES) {
      if (hasOwn(snapshot, strategy) && snapshot[strategy] !== undefined) {
        if (chosen !== null) return null;
        chosen = strategy;
      }
    }
    if (chosen === null) return null;
    const nsVal = hasOwn(snapshot, 'namespace')
      ? snapshot.namespace
      : undefined;
    const hasNamespace = nsVal !== undefined;
    if (hasNamespace && (chosen !== 'source' || typeof nsVal !== 'string')) {
      return null;
    }

    if (chosen === 'objectId') {
      return typeof snapshot.objectId === 'string'
        ? { strategy: 'objectId', objectId: snapshot.objectId }
        : null;
    }
    if (chosen === 'locator') {
      return typeof snapshot.locator === 'string'
        ? { strategy: 'locator', locator: snapshot.locator }
        : null;
    }
    if (chosen === 'source') {
      if (typeof snapshot.source !== 'string') return null;
      return hasNamespace
        ? {
            strategy: 'source',
            source: snapshot.source,
            namespace: nsVal as string,
          }
        : { strategy: 'source', source: snapshot.source };
    }
    const selectorMeta = snapshot.meta;
    if (!isPlainRecord(selectorMeta)) return null;
    const keys = Object.keys(selectorMeta);
    if (keys.length === 0) return null;
    const entries: Array<[string, string]> = [];
    for (const key of keys) {
      const value = selectorMeta[key];
      if (typeof value !== 'string') return null;
      entries.push([key, value]);
    }
    return { strategy: 'meta', entries };
  } catch {
    return null;
  }
}

export function resolveEvidenceSelector(
  selector: CegEvidenceSelector,
  catalog: EvidenceCatalog,
  path: string
):
  | { ok: true; id: string; text: string }
  | { ok: false; diagnostic: CegDiagnostic } {
  const normalized = normalizeSelector(selector);
  if (!normalized || !isPlainRecord(catalog)) {
    return evidenceNotFound(path);
  }
  let rawObjects: unknown;
  let len = 0;
  try {
    if (!hasOwn(catalog, 'objects')) {
      return evidenceNotFound(path);
    }
    rawObjects = catalog.objects;
    if (!Array.isArray(rawObjects)) {
      return evidenceNotFound(path);
    }
    const rawLen = rawObjects.length;
    if (
      typeof rawLen !== 'number' ||
      !Number.isSafeInteger(rawLen) ||
      rawLen < 0 ||
      Object.is(rawLen, -0)
    ) {
      return evidenceNotFound(path);
    }
    len = rawLen;
  } catch {
    return evidenceNotFound(path);
  }
  const objectList = rawObjects as unknown[];
  const matches: Array<{ id: string; text: string }> = [];
  for (let i = 0; i < len; i += 1) {
    let object: unknown;
    try {
      if (!Object.is(objectList.length, len)) {
        return evidenceNotFound(path);
      }
      if (!hasOwn(objectList, i)) {
        return evidenceNotFound(path);
      }
      object = objectList[i];
      if (!Object.is(objectList.length, len)) {
        return evidenceNotFound(path);
      }
    } catch {
      return evidenceNotFound(path);
    }
    const matched = matchEvidenceObject(normalized, object);
    if (matched) matches.push(matched);
  }
  try {
    if (!Object.is(objectList.length, len)) {
      return evidenceNotFound(path);
    }
  } catch {
    return evidenceNotFound(path);
  }
  if (matches.length === 0) {
    return evidenceNotFound(path);
  }
  if (matches.length > 1) {
    return {
      ok: false,
      diagnostic: diagnostic(
        'error',
        'CEG_EVIDENCE_AMBIGUOUS',
        path,
        `Evidence selector matches ${matches.length} objects. Name an objectId.`
      ),
    };
  }
  return { ok: true, id: matches[0]!.id, text: matches[0]!.text };
}

type NodeUtilTypes = {
  isNativeError(value: unknown): boolean;
  isDate(value: unknown): boolean;
  isRegExp(value: unknown): boolean;
  isMap(value: unknown): boolean;
  isSet(value: unknown): boolean;
  isWeakMap(value: unknown): boolean;
  isWeakSet(value: unknown): boolean;
  isPromise(value: unknown): boolean;
  isAnyArrayBuffer(value: unknown): boolean;
  isBoxedPrimitive(value: unknown): boolean;
  isArgumentsObject(value: unknown): boolean;
  isGeneratorObject(value: unknown): boolean;
  isModuleNamespaceObject(value: unknown): boolean;
};

const NODE_UTIL_TYPES: NodeUtilTypes | undefined = (() => {
  try {
    const proc = (
      globalThis as {
        process?: { getBuiltinModule?: (id: string) => unknown };
      }
    ).process;
    if (proc && typeof proc.getBuiltinModule === 'function') {
      const mod = proc.getBuiltinModule('node:util') as
        { types?: NodeUtilTypes } | undefined;
      if (mod && mod.types && typeof mod.types.isNativeError === 'function') {
        return mod.types;
      }
    }
  } catch {
    // non-Node or older Node runtime; fall back to pure ECMAScript probes
  }
  return undefined;
})();

const TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const GET_PROTOTYPE_OF = Object.getPrototypeOf;
const REFLECT_APPLY = Reflect.apply;
const TYPED_ARRAY_PROTO = GET_PROTOTYPE_OF(Uint8Array.prototype);
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const URL_HREF =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const URL_SEARCH_PARAMS_HAS =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;
const ABORT_SIGNAL_ABORTED =
  typeof AbortSignal === 'function'
    ? Object.getOwnPropertyDescriptor(AbortSignal.prototype, 'aborted')?.get
    : undefined;
const ABORT_CONTROLLER_SIGNAL =
  typeof AbortController === 'function'
    ? Object.getOwnPropertyDescriptor(AbortController.prototype, 'signal')?.get
    : undefined;
const BLOB_SIZE =
  typeof Blob === 'function'
    ? Object.getOwnPropertyDescriptor(Blob.prototype, 'size')?.get
    : undefined;
const TEXT_ENCODER_ENCODING =
  typeof TextEncoder === 'function'
    ? Object.getOwnPropertyDescriptor(TextEncoder.prototype, 'encoding')?.get
    : undefined;
const TEXT_DECODER_ENCODING =
  typeof TextDecoder === 'function'
    ? Object.getOwnPropertyDescriptor(TextDecoder.prototype, 'encoding')?.get
    : undefined;
const WELL_KNOWN_SYMBOLS = new Set<symbol>(
  Object.getOwnPropertyNames(Symbol)
    .map((key) => (Symbol as unknown as Record<string, unknown>)[key])
    .filter((entry): entry is symbol => typeof entry === 'symbol')
);
const DOM_EXCEPTION_GETTER: ((this: unknown) => unknown) | undefined = (() => {
  if (typeof DOMException !== 'function') return undefined;
  let sampleNull: object;
  let sampleObj: object;
  try {
    sampleNull = Object.setPrototypeOf(new DOMException(''), null);
    sampleObj = Object.setPrototypeOf(new DOMException(''), Object.prototype);
  } catch {
    return undefined;
  }
  const proto = DOMException.prototype;
  for (const key of ['name', 'message', 'code'] as const) {
    const getter = Object.getOwnPropertyDescriptor(proto, key)?.get;
    if (typeof getter !== 'function') continue;
    let rejectsEmpty = false;
    try {
      REFLECT_APPLY(getter, {}, []);
    } catch {
      rejectsEmpty = true;
    }
    if (!rejectsEmpty) continue;
    let rejectsPlainFields = false;
    try {
      REFLECT_APPLY(getter, { name: 'x', message: 'y', code: 1 }, []);
    } catch {
      rejectsPlainFields = true;
    }
    if (!rejectsPlainFields) continue;
    try {
      REFLECT_APPLY(getter, sampleNull, []);
      REFLECT_APPLY(getter, sampleObj, []);
      return getter;
    } catch {
      // try next DOMException getter
    }
  }
  return undefined;
})();
const DOM_EXCEPTION_BRAND_SYMBOLS: readonly symbol[] = (() => {
  if (typeof DOMException !== 'function') return [];
  try {
    return Object.getOwnPropertySymbols(new DOMException('')).filter(
      (sym) => Symbol.keyFor(sym) === undefined && !WELL_KNOWN_SYMBOLS.has(sym)
    );
  } catch {
    return [];
  }
})();
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const SENTINEL_TARGET: object = {};
const NOOP = (): void => {};

function hasOwn(record: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(HAS_OWN, record, [key]);
}

function hasExoticBrand(value: object): boolean {
  if (
    value === RegExp.prototype ||
    value === Date.prototype ||
    value === Map.prototype ||
    value === Set.prototype ||
    value === WeakMap.prototype ||
    value === WeakSet.prototype ||
    (typeof WeakRef === 'function' && value === WeakRef.prototype) ||
    (typeof FinalizationRegistry === 'function' &&
      value === FinalizationRegistry.prototype) ||
    value === Promise.prototype ||
    value === Error.prototype ||
    value === ArrayBuffer.prototype ||
    (typeof SharedArrayBuffer === 'function' &&
      value === SharedArrayBuffer.prototype) ||
    value === DataView.prototype ||
    value === TYPED_ARRAY_PROTO ||
    (typeof URL === 'function' && value === URL.prototype) ||
    (typeof URLSearchParams === 'function' &&
      value === URLSearchParams.prototype) ||
    (typeof AbortSignal === 'function' && value === AbortSignal.prototype) ||
    (typeof AbortController === 'function' &&
      value === AbortController.prototype) ||
    (typeof Blob === 'function' && value === Blob.prototype) ||
    (typeof TextEncoder === 'function' && value === TextEncoder.prototype) ||
    (typeof TextDecoder === 'function' && value === TextDecoder.prototype) ||
    (typeof DOMException === 'function' && value === DOMException.prototype)
  ) {
    return true;
  }
  try {
    if (ArrayBuffer.isView(value)) return true;
  } catch {
    return true;
  }
  try {
    if (hasOwn(value, Symbol.toStringTag)) return true;
    if (
      (value as Record<PropertyKey, unknown>)[Symbol.toStringTag] !== undefined
    ) {
      return true;
    }
    let cursor: unknown = GET_PROTOTYPE_OF(value);
    while (cursor && typeof cursor === 'object') {
      if (hasOwn(cursor, Symbol.toStringTag)) return true;
      cursor = GET_PROTOTYPE_OF(cursor);
    }
    if (REFLECT_APPLY(TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  if (NODE_UTIL_TYPES) {
    try {
      if (
        NODE_UTIL_TYPES.isNativeError(value) ||
        NODE_UTIL_TYPES.isDate(value) ||
        NODE_UTIL_TYPES.isRegExp(value) ||
        NODE_UTIL_TYPES.isMap(value) ||
        NODE_UTIL_TYPES.isSet(value) ||
        NODE_UTIL_TYPES.isWeakMap(value) ||
        NODE_UTIL_TYPES.isWeakSet(value) ||
        NODE_UTIL_TYPES.isPromise(value) ||
        NODE_UTIL_TYPES.isAnyArrayBuffer(value) ||
        NODE_UTIL_TYPES.isBoxedPrimitive(value) ||
        NODE_UTIL_TYPES.isArgumentsObject(value) ||
        NODE_UTIL_TYPES.isGeneratorObject(value) ||
        NODE_UTIL_TYPES.isModuleNamespaceObject(value)
      ) {
        return true;
      }
    } catch {
      return true;
    }
  } else {
    if (MAP_SIZE) {
      try {
        REFLECT_APPLY(MAP_SIZE, value, []);
        return true;
      } catch {
        // not a Map
      }
    }
    if (SET_SIZE) {
      try {
        REFLECT_APPLY(SET_SIZE, value, []);
        return true;
      } catch {
        // not a Set
      }
    }
    try {
      REFLECT_APPLY(WEAK_MAP_HAS, value, [SENTINEL_TARGET]);
      return true;
    } catch {
      // not a WeakMap
    }
    try {
      REFLECT_APPLY(WEAK_SET_HAS, value, [SENTINEL_TARGET]);
      return true;
    } catch {
      // not a WeakSet
    }
    try {
      const chained = REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]) as
        Promise<unknown> | undefined;
      if (chained && typeof chained.catch === 'function') {
        chained.catch(NOOP);
      }
      return true;
    } catch {
      // not a Promise
    }
    if (ARRAY_BUFFER_BYTE_LENGTH) {
      try {
        REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
        return true;
      } catch {
        // not an ArrayBuffer
      }
    }
    if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
      try {
        REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
        return true;
      } catch {
        // not a SharedArrayBuffer
      }
    }
    try {
      REFLECT_APPLY(SYMBOL_VALUE_OF, value, []);
      return true;
    } catch {
      // not a boxed Symbol
    }
    if (BIGINT_VALUE_OF) {
      try {
        REFLECT_APPLY(BIGINT_VALUE_OF, value, []);
        return true;
      } catch {
        // not a boxed BigInt
      }
    }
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
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [SENTINEL_TARGET]);
      return true;
    } catch {
      // not a FinalizationRegistry
    }
  }
  if (URL_HREF) {
    try {
      REFLECT_APPLY(URL_HREF, value, []);
      return true;
    } catch {
      // not a URL
    }
  }
  if (URL_SEARCH_PARAMS_HAS) {
    try {
      REFLECT_APPLY(URL_SEARCH_PARAMS_HAS, value, ['']);
      return true;
    } catch {
      // not URLSearchParams
    }
  }
  if (ABORT_SIGNAL_ABORTED) {
    try {
      REFLECT_APPLY(ABORT_SIGNAL_ABORTED, value, []);
      return true;
    } catch {
      // not AbortSignal
    }
  }
  if (ABORT_CONTROLLER_SIGNAL) {
    try {
      REFLECT_APPLY(ABORT_CONTROLLER_SIGNAL, value, []);
      return true;
    } catch {
      // not AbortController
    }
  }
  if (BLOB_SIZE) {
    try {
      REFLECT_APPLY(BLOB_SIZE, value, []);
      return true;
    } catch {
      // not Blob
    }
  }
  if (TEXT_ENCODER_ENCODING) {
    try {
      REFLECT_APPLY(TEXT_ENCODER_ENCODING, value, []);
      return true;
    } catch {
      // not TextEncoder
    }
  }
  if (TEXT_DECODER_ENCODING) {
    try {
      REFLECT_APPLY(TEXT_DECODER_ENCODING, value, []);
      return true;
    } catch {
      // not TextDecoder
    }
  }
  if (DOM_EXCEPTION_GETTER) {
    try {
      REFLECT_APPLY(DOM_EXCEPTION_GETTER, value, []);
      return true;
    } catch {
      // not DOMException
    }
  }
  if (DOM_EXCEPTION_BRAND_SYMBOLS.length > 0) {
    try {
      for (const sym of DOM_EXCEPTION_BRAND_SYMBOLS) {
        if (hasOwn(value, sym)) return true;
      }
    } catch {
      return true;
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

const ALLOWED_SELECTOR_KEYS = new Set([
  'objectId',
  'source',
  'namespace',
  'locator',
  'meta',
]);
const SELECTOR_STRATEGIES = ['objectId', 'source', 'locator', 'meta'] as const;

function matchEvidenceObject(
  selector: NormalizedSelector,
  object: unknown
): { id: string; text: string } | null {
  if (!isPlainRecord(object)) return null;
  try {
    const id = hasOwn(object, 'id') ? object.id : undefined;
    const text = hasOwn(object, 'text') ? object.text : undefined;
    if (typeof id !== 'string' || typeof text !== 'string') return null;

    if (selector.strategy === 'objectId') {
      return id === selector.objectId ? { id, text } : null;
    }
    if (selector.strategy === 'locator') {
      const locator = hasOwn(object, 'locator') ? object.locator : undefined;
      return locator === selector.locator ? { id, text } : null;
    }
    if (selector.strategy === 'source') {
      const source = hasOwn(object, 'source') ? object.source : undefined;
      if (source !== selector.source) return null;
      if (selector.namespace !== undefined) {
        const namespace = hasOwn(object, 'namespace')
          ? object.namespace
          : undefined;
        if (namespace !== selector.namespace) return null;
      }
      return { id, text };
    }
    const objectMeta = hasOwn(object, 'meta') ? object.meta : undefined;
    if (!isPlainRecord(objectMeta)) return null;
    for (const [key, value] of selector.entries) {
      if (key === 'kind') {
        const kind = hasOwn(object, 'kind') ? object.kind : undefined;
        if (kind !== value) return null;
        continue;
      }
      if (!hasOwn(objectMeta, key) || objectMeta[key] !== value) return null;
    }
    return { id, text };
  } catch {
    return null;
  }
}

function toEvidenceObject(
  object: KnowledgeObjectV1,
  text: string
): EvidenceObject {
  const meta: Record<string, string> = {};
  for (const [key, value] of Object.entries(object.meta)) {
    if (typeof value === 'string') {
      Object.defineProperty(meta, key, {
        value,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
  }
  const row: EvidenceObject = { id: object.id, kind: object.kind, meta, text };
  if (hasOwn(meta, 'source') && meta.source.length > 0)
    row.source = meta.source;
  if (hasOwn(meta, 'namespace') && meta.namespace.length > 0)
    row.namespace = meta.namespace;
  if (hasOwn(meta, 'locator') && meta.locator.length > 0)
    row.locator = meta.locator;
  return row;
}
