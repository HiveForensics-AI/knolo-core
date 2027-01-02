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

type HostTypeCheck = (value: unknown) => boolean;

const MAX_ARRAY_LENGTH = 0xffff_ffff;
const DENSE_SCAN_THRESHOLD = 256;
const NOOP = (): void => {};
const WEAK_PROBE_KEY: object = {};
const PROMISE_THEN = Promise.prototype.then;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_SET_ADD = WeakSet.prototype.add;
const CLEARED_PLAIN_OBJECTS = new WeakSet<object>();

const UTIL_TYPES = ((): Record<string, HostTypeCheck> | undefined => {
  try {
    const host = globalThis as {
      process?: {
        getBuiltinModule?: (
          id: string
        ) => Record<string, HostTypeCheck> | undefined;
      };
    };
    return host.process?.getBuiltinModule?.('node:util/types');
  } catch {
    return undefined;
  }
})();

const HOST_BRAND_CHECK_NAMES = [
  'isNativeError',
  'isDate',
  'isRegExp',
  'isMap',
  'isSet',
  'isWeakMap',
  'isWeakSet',
  'isPromise',
  'isBoxedPrimitive',
  'isAnyArrayBuffer',
  'isArrayBufferView',
  'isArgumentsObject',
  'isGeneratorObject',
  'isMapIterator',
  'isSetIterator',
  'isModuleNamespaceObject',
  'isExternal',
  'isAsyncFunction',
  'isDataView',
  'isTypedArray',
  'isKeyObject',
  'isCryptoKey',
] as const;

const HOST_BRAND_CHECKS: HostTypeCheck[] = UTIL_TYPES
  ? HOST_BRAND_CHECK_NAMES.map((name) => UTIL_TYPES[name]).filter(
      (fn): fn is HostTypeCheck => typeof fn === 'function'
    )
  : [];
const HOST_IS_PROMISE =
  typeof UTIL_TYPES?.isPromise === 'function'
    ? UTIL_TYPES.isPromise
    : undefined;
const HOST_IS_PROXY =
  typeof UTIL_TYPES?.isProxy === 'function' ? UTIL_TYPES.isProxy : undefined;

function getterOf(
  proto: object | undefined,
  key: string
): Function | undefined {
  if (!proto) return undefined;
  return Object.getOwnPropertyDescriptor(proto, key)?.get;
}

const OBJ_HAS_OWN = Object.prototype.hasOwnProperty;
const WELL_KNOWN_SYMBOLS = new Set<symbol>(
  Object.getOwnPropertyNames(Symbol)
    .map((key) => (Symbol as unknown as Record<string, unknown>)[key])
    .filter((item): item is symbol => typeof item === 'symbol')
);
const DOM_EXCEPTION_PROTO: object | undefined =
  typeof DOMException === 'function' &&
  typeof DOMException.prototype === 'object' &&
  DOMException.prototype !== null
    ? DOMException.prototype
    : undefined;

const DOM_EXCEPTION_GETTER: Function | undefined = (() => {
  if (typeof DOMException !== 'function' || !DOM_EXCEPTION_PROTO) {
    return undefined;
  }
  let strippedNull: object;
  let strippedObj: object;
  try {
    strippedNull = Object.setPrototypeOf(new DOMException(''), null);
    strippedObj = Object.setPrototypeOf(new DOMException(''), Object.prototype);
  } catch {
    return undefined;
  }
  const plainEmpty = {};
  const plainFields = { name: 'x', message: 'y', code: 1 };
  for (const key of ['name', 'message', 'code']) {
    const getter = getterOf(DOM_EXCEPTION_PROTO, key);
    if (!getter) continue;
    let throwsOnEmpty = false;
    try {
      Reflect.apply(getter, plainEmpty, []);
    } catch {
      throwsOnEmpty = true;
    }
    if (!throwsOnEmpty) continue;
    let throwsOnFields = false;
    try {
      Reflect.apply(getter, plainFields, []);
    } catch {
      throwsOnFields = true;
    }
    if (!throwsOnFields) continue;
    try {
      Reflect.apply(getter, strippedNull, []);
      Reflect.apply(getter, strippedObj, []);
      return getter;
    } catch {
      // getter does not succeed on stripped DOMException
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

function hasDomExceptionBrandSymbol(value: object): boolean {
  if (DOM_EXCEPTION_BRAND_SYMBOLS.length === 0) return false;
  try {
    for (const sym of DOM_EXCEPTION_BRAND_SYMBOLS) {
      if (Reflect.apply(OBJ_HAS_OWN, value, [sym])) {
        return true;
      }
    }
    return false;
  } catch {
    return true;
  }
}

const MAP_ITER_NEXT: Function | undefined = (() => {
  try {
    const proto = Object.getPrototypeOf(new Map().entries());
    return typeof proto?.next === 'function' ? proto.next : undefined;
  } catch {
    return undefined;
  }
})();
const SET_ITER_NEXT: Function | undefined = (() => {
  try {
    const proto = Object.getPrototypeOf(new Set().values());
    return typeof proto?.next === 'function' ? proto.next : undefined;
  } catch {
    return undefined;
  }
})();
const ARRAY_ITER_NEXT: Function | undefined = (() => {
  try {
    const proto = Object.getPrototypeOf([].values());
    return typeof proto?.next === 'function' ? proto.next : undefined;
  } catch {
    return undefined;
  }
})();
const STRING_ITER_NEXT: Function | undefined = (() => {
  try {
    const proto = Object.getPrototypeOf(''[Symbol.iterator]());
    return typeof proto?.next === 'function' ? proto.next : undefined;
  } catch {
    return undefined;
  }
})();
const REGEXP_STRING_ITER_NEXT: Function | undefined = (() => {
  try {
    const proto = Object.getPrototypeOf('a'.matchAll(/a/g));
    return typeof proto?.next === 'function' ? proto.next : undefined;
  } catch {
    return undefined;
  }
})();
const SYNC_GEN_RETURN: Function | undefined = (() => {
  try {
    const proto = Object.getPrototypeOf((function* () {})());
    return typeof proto?.return === 'function' ? proto.return : undefined;
  } catch {
    return undefined;
  }
})();

type BrandProbe = [Function | undefined, unknown[]];

const ALWAYS_PROBES: BrandProbe[] = [
  [DOM_EXCEPTION_GETTER, []],
  [typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined, []],
  [
    typeof FinalizationRegistry === 'function'
      ? FinalizationRegistry.prototype.unregister
      : undefined,
    [WEAK_PROBE_KEY],
  ],
  [typeof URL === 'function' ? getterOf(URL.prototype, 'href') : undefined, []],
  [
    typeof URLSearchParams === 'function'
      ? URLSearchParams.prototype.has
      : undefined,
    [''],
  ],
  [
    typeof AbortController === 'function'
      ? getterOf(AbortController.prototype, 'signal')
      : undefined,
    [],
  ],
];

const SYMBOL_GUARDED_PROBES: BrandProbe[] = [
  [
    typeof Blob === 'function' ? getterOf(Blob.prototype, 'size') : undefined,
    [],
  ],
  [
    typeof AbortSignal === 'function'
      ? getterOf(AbortSignal.prototype, 'aborted')
      : undefined,
    [],
  ],
];

const FALLBACK_PROBES: BrandProbe[] = [
  [Date.prototype.getTime, []],
  [Map.prototype.has, [undefined]],
  [Set.prototype.has, [undefined]],
  [WeakMap.prototype.has, [WEAK_PROBE_KEY]],
  [WeakSet.prototype.has, [WEAK_PROBE_KEY]],
  [String.prototype.valueOf, []],
  [Number.prototype.valueOf, []],
  [Boolean.prototype.valueOf, []],
  [Symbol.prototype.valueOf, []],
  [typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined, []],
  [getterOf(RegExp.prototype, 'source'), []],
  [getterOf(ArrayBuffer.prototype, 'byteLength'), []],
  [
    typeof SharedArrayBuffer === 'function'
      ? getterOf(SharedArrayBuffer.prototype, 'byteLength')
      : undefined,
    [],
  ],
  [PROMISE_THEN, [NOOP, NOOP]],
  [MAP_ITER_NEXT, []],
  [SET_ITER_NEXT, []],
  [ARRAY_ITER_NEXT, []],
  [STRING_ITER_NEXT, []],
  [REGEXP_STRING_ITER_NEXT, []],
  [SYNC_GEN_RETURN, []],
];

function matchesProbeList(
  value: object,
  probes: readonly BrandProbe[]
): boolean {
  for (const [fn, args] of probes) {
    if (!fn) continue;
    try {
      Reflect.apply(fn, value, args);
      return true;
    } catch {
      // value does not carry this built-in slot
    }
  }
  return false;
}

function hasBuiltinBrand(value: object): boolean {
  const canCache = HOST_IS_PROXY !== undefined && !HOST_IS_PROXY(value);
  if (canCache && WEAK_SET_HAS.call(CLEARED_PLAIN_OBJECTS, value)) {
    return false;
  }
  if (DOM_EXCEPTION_PROTO !== undefined && value === DOM_EXCEPTION_PROTO) {
    return true;
  }
  if (HOST_BRAND_CHECKS.length > 0) {
    for (const check of HOST_BRAND_CHECKS) {
      if (check(value)) {
        if (HOST_IS_PROMISE && HOST_IS_PROMISE(value)) {
          try {
            Reflect.apply(PROMISE_THEN, value, [NOOP, NOOP]);
          } catch {
            // ignore hostile constructor getter
          }
        }
        return true;
      }
    }
  } else {
    if (value instanceof Error) return true;
    if (matchesProbeList(value, FALLBACK_PROBES)) return true;
  }
  if (matchesProbeList(value, ALWAYS_PROBES)) return true;
  if (hasDomExceptionBrandSymbol(value)) return true;
  if (
    Object.getOwnPropertySymbols(value).length > 0 &&
    matchesProbeList(value, SYMBOL_GUARDED_PROBES)
  ) {
    return true;
  }
  if (canCache) {
    WEAK_SET_ADD.call(CLEARED_PLAIN_OBJECTS, value);
  }
  return false;
}

function safeIsArray(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function sanitizeIfRevoked(value: unknown): unknown {
  if (typeof value !== 'object' || value === null) return value;
  try {
    Object.getPrototypeOf(value);
    return value;
  } catch {
    return null;
  }
}

function isValidArrayLength(len: unknown): len is number {
  return (
    typeof len === 'number' &&
    Number.isSafeInteger(len) &&
    len >= 0 &&
    len <= MAX_ARRAY_LENGTH &&
    !Object.is(len, -0)
  );
}

function isValidDenseArray(arr: unknown[], len: unknown): len is number {
  if (!isValidArrayLength(len)) return false;
  if (len === 0) return true;
  try {
    if (!hasOwn(arr, 0) || !hasOwn(arr, len - 1)) return false;
    if (
      len > DENSE_SCAN_THRESHOLD &&
      Object.getOwnPropertyNames(arr).length < len + 1
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || safeIsArray(value))
    return false;
  try {
    if (ArrayBuffer.isView(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (Symbol.toStringTag in value) return false;
    if (Object.prototype.toString.call(value) !== '[object Object]')
      return false;
    return !hasBuiltinBrand(value);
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
  if (!rawObjectsField.ok || !safeIsArray(rawObjectsField.value)) return null;
  const rawObjects = rawObjectsField.value;
  let objLen: number;
  try {
    objLen = rawObjects.length;
  } catch {
    return null;
  }
  if (!isValidDenseArray(rawObjects, objLen)) return null;
  const objects: EvidenceObject[] = [];
  for (let i = 0; i < objLen; i += 1) {
    let raw: unknown;
    try {
      if (!Object.is(rawObjects.length, objLen)) return null;
      if (!hasOwn(rawObjects, i)) return null;
      raw = rawObjects[i];
      if (!Object.is(rawObjects.length, objLen)) return null;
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
    if (!Object.is(rawObjects.length, objLen)) return null;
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
    !safeIsArray(rawRelations) ||
    !safeIsArray(rawBindings)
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
      defineOwn(
        evidenceSnapshot,
        alias,
        sanitizeIfRevoked(rawSelector) as CegEvidenceSelector
      );
    }
  }

  const relationsSnapshot: unknown[] = [];
  let relLen: number;
  try {
    relLen = rawRelations.length;
  } catch {
    return invalidSourceReview();
  }
  if (
    !isValidArrayLength(relLen) ||
    (relLen > DENSE_SCAN_THRESHOLD && !isValidDenseArray(rawRelations, relLen))
  ) {
    return invalidSourceReview();
  }
  for (let i = 0; i < relLen; i += 1) {
    try {
      if (!Object.is(rawRelations.length, relLen)) return invalidSourceReview();
      if (!hasOwn(rawRelations, i)) {
        relationsSnapshot.push(undefined);
      } else {
        const rel = rawRelations[i];
        if (!Object.is(rawRelations.length, relLen))
          return invalidSourceReview();
        relationsSnapshot.push(
          isPlainRecord(rel)
            ? (snapshotPlainShallow(rel) ?? undefined)
            : sanitizeIfRevoked(rel)
        );
      }
    } catch {
      relationsSnapshot.push(undefined);
    }
  }
  try {
    if (!Object.is(rawRelations.length, relLen)) return invalidSourceReview();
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
  if (
    !isValidArrayLength(bindLen) ||
    (bindLen > DENSE_SCAN_THRESHOLD && !isValidDenseArray(rawBindings, bindLen))
  ) {
    return invalidSourceReview();
  }
  for (let i = 0; i < bindLen; i += 1) {
    try {
      if (!Object.is(rawBindings.length, bindLen)) return invalidSourceReview();
      if (!hasOwn(rawBindings, i)) {
        bindingsSnapshot.push(undefined);
      } else {
        const rawBinding = rawBindings[i];
        if (!Object.is(rawBindings.length, bindLen))
          return invalidSourceReview();
        if (!isPlainRecord(rawBinding)) {
          bindingsSnapshot.push(sanitizeIfRevoked(rawBinding));
        } else {
          const cloned = snapshotPlainShallow(rawBinding);
          if (!cloned) {
            bindingsSnapshot.push(undefined);
          } else {
            const rawBindingReqs = hasOwn(cloned, 'requirements')
              ? cloned.requirements
              : undefined;
            if (safeIsArray(rawBindingReqs)) {
              let reqLen: number;
              let mutated = false;
              const reqs: unknown[] = [];
              try {
                reqLen = rawBindingReqs.length;
                if (!isValidDenseArray(rawBindingReqs, reqLen)) {
                  mutated = true;
                } else {
                  for (let j = 0; j < reqLen; j += 1) {
                    if (!Object.is(rawBindingReqs.length, reqLen)) {
                      mutated = true;
                      break;
                    }
                    if (!hasOwn(rawBindingReqs, j)) {
                      mutated = true;
                      break;
                    }
                    let item: unknown;
                    try {
                      item = rawBindingReqs[j];
                    } catch {
                      item = undefined;
                    }
                    if (!Object.is(rawBindingReqs.length, reqLen)) {
                      mutated = true;
                      break;
                    }
                    reqs.push(item);
                  }
                  if (!mutated && !Object.is(rawBindingReqs.length, reqLen)) {
                    mutated = true;
                  }
                }
              } catch {
                mutated = true;
              }
              defineOwn(cloned, 'requirements', mutated ? null : reqs);
            } else if (rawBindingReqs !== undefined) {
              // Revoked Proxy or non-array value: ensure lint rejects safely without raw IsArray throw.
              try {
                if (
                  typeof rawBindingReqs === 'object' &&
                  rawBindingReqs !== null
                ) {
                  Object.getPrototypeOf(rawBindingReqs);
                }
              } catch {
                defineOwn(cloned, 'requirements', null);
              }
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
    if (!Object.is(rawBindings.length, bindLen)) return invalidSourceReview();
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
    if (!safeIsArray(rawRequirements)) {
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
        if (!isValidDenseArray(rawRequirements, reqLen)) {
          malformedReq = true;
        } else {
          for (let i = 0; i < reqLen; i += 1) {
            if (!Object.is(rawRequirements.length, reqLen)) {
              malformedReq = true;
              break;
            }
            if (!hasOwn(rawRequirements, i)) {
              malformedReq = true;
              break;
            }
            let item: unknown;
            try {
              item = rawRequirements[i];
            } catch {
              malformedReq = true;
              continue;
            }
            if (!Object.is(rawRequirements.length, reqLen)) {
              malformedReq = true;
              break;
            }
            if (typeof item !== 'string') {
              malformedReq = true;
              continue;
            }
            reqs.push(item);
          }
          if (!malformedReq && !Object.is(rawRequirements.length, reqLen)) {
            malformedReq = true;
          }
        }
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
        const rawReqs = safeIsArray(binding.requirements)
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
  if (!isValidArrayLength(len)) return null;
  const out: unknown[] = [];
  if (len <= DENSE_SCAN_THRESHOLD) {
    for (let i = 0; i < len; i += 1) {
      try {
        if (!Object.is(value.length, len)) return null;
        if (!hasOwn(value, i)) continue;
        const item = value[i];
        if (!Object.is(value.length, len)) return null;
        out.push(item);
      } catch {
        continue;
      }
    }
  } else {
    let names: string[];
    try {
      names = Object.getOwnPropertyNames(value);
    } catch {
      return null;
    }
    const indices: number[] = [];
    for (const key of names) {
      const idx = Number(key);
      if (
        Number.isInteger(idx) &&
        idx >= 0 &&
        idx < len &&
        String(idx) === key
      ) {
        indices.push(idx);
      }
    }
    indices.sort((a, b) => a - b);
    for (const idx of indices) {
      try {
        if (!Object.is(value.length, len)) return null;
        if (!hasOwn(value, idx)) continue;
        const item = value[idx];
        if (!Object.is(value.length, len)) return null;
        out.push(item);
      } catch {
        continue;
      }
    }
  }
  try {
    return Object.is(value.length, len) ? out : null;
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
    !safeIsArray(rawConceptsField.value) ||
    !safeIsArray(rawRelationsField.value) ||
    !safeIsArray(rawBindingsField.value) ||
    !safeIsArray(rawDiagnosticsField.value)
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
    if (rawReqsField.ok && safeIsArray(rawReqsField.value)) {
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
