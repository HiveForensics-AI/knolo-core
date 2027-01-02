import { openEvidenceCatalog } from './catalog.js';
import { CEG_SOURCE_VERSION } from './constants.js';
import {
  diagnostic,
  isReservedObjectKey,
  sortDiagnostics,
  type CegDiagnostic,
} from './diagnostics.js';
import {
  canonicalCegSource,
  type CegEvidenceSelector,
  type CegSourceV1,
} from './model.js';
import type { KarImageInput } from '../v5.js';

/** Read the single `claims` object from a Knowledge Image. Zero or many claims objects fail closed. */
export function readImageClaimGraph(
  image: KarImageInput
): { ok: true; claim: unknown } | { ok: false; diagnostics: CegDiagnostic[] } {
  const opened = openEvidenceCatalog(image);
  if (!opened.ok) return opened;
  const claims = opened.catalog.objects.filter(
    (object) => object.kind === 'claims'
  );
  if (claims.length === 0) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'image',
          'The Knowledge Image has no claims object.'
        ),
      ],
    };
  }
  if (claims.length > 1) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_EVIDENCE_AMBIGUOUS',
          'image',
          'The Knowledge Image has more than one claims object.'
        ),
      ],
    };
  }
  const text = claims[0]?.text ?? '';
  try {
    return { ok: true, claim: JSON.parse(text) as unknown };
  } catch {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_PARSE',
          'claims',
          'The claims object is not JSON.'
        ),
      ],
    };
  }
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

function hasOwnProp(record: object, key: PropertyKey): boolean {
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
    if (hasOwnProp(value, Symbol.toStringTag)) return true;
    if (
      (value as Record<PropertyKey, unknown>)[Symbol.toStringTag] !== undefined
    ) {
      return true;
    }
    let cursor: unknown = GET_PROTOTYPE_OF(value);
    while (cursor && typeof cursor === 'object') {
      if (hasOwnProp(cursor, Symbol.toStringTag)) return true;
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
        if (hasOwnProp(value, sym)) return true;
      }
    } catch {
      return true;
    }
  }
  return false;
}
const READ_ERROR = Symbol('read-error');

function isRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

function safeOwnField(record: Record<string, unknown>, key: string): unknown {
  try {
    return hasOwnProp(record, key) ? record[key] : undefined;
  } catch {
    return READ_ERROR;
  }
}

function snapshotDenseArray(value: unknown): unknown[] | null {
  try {
    if (!Array.isArray(value)) return null;
    const len = value.length;
    if (
      typeof len !== 'number' ||
      !Number.isSafeInteger(len) ||
      len < 0 ||
      Object.is(len, -0)
    ) {
      return null;
    }
    const out: unknown[] = [];
    for (let i = 0; i < len; i += 1) {
      if (!Object.is(value.length, len)) return null;
      if (!hasOwnProp(value, i)) return null;
      const item = value[i];
      if (!Object.is(value.length, len)) return null;
      out.push(item);
    }
    if (!Object.is(value.length, len)) return null;
    return out;
  } catch {
    return null;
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

function cloneValidSelector(value: unknown): CegEvidenceSelector | null {
  if (!isRecord(value)) return null;
  try {
    const snap: Record<string, unknown> = Object.create(null);
    for (const key of Object.keys(value)) {
      const entry = value[key];
      if (entry !== undefined && !ALLOWED_SELECTOR_KEYS.has(key)) return null;
      snap[key] = entry;
    }
    let chosen: (typeof SELECTOR_STRATEGIES)[number] | null = null;
    for (const strategy of SELECTOR_STRATEGIES) {
      if (hasOwnProp(snap, strategy) && snap[strategy] !== undefined) {
        if (chosen !== null) return null;
        chosen = strategy;
      }
    }
    if (chosen === null) return null;
    const hasNamespace =
      hasOwnProp(snap, 'namespace') && snap.namespace !== undefined;
    if (
      hasNamespace &&
      (chosen !== 'source' || typeof snap.namespace !== 'string')
    ) {
      return null;
    }
    if (chosen === 'objectId') {
      return typeof snap.objectId === 'string' && snap.objectId.length > 0
        ? { objectId: snap.objectId }
        : null;
    }
    if (chosen === 'locator') {
      return typeof snap.locator === 'string' && snap.locator.length > 0
        ? { locator: snap.locator }
        : null;
    }
    if (chosen === 'source') {
      if (typeof snap.source !== 'string' || snap.source.length === 0) {
        return null;
      }
      return hasNamespace
        ? { source: snap.source, namespace: snap.namespace as string }
        : { source: snap.source };
    }
    if (!isRecord(snap.meta)) return null;
    const metaKeys = Object.keys(snap.meta);
    if (metaKeys.length === 0) return null;
    const meta: Record<string, string> = {};
    for (const k of metaKeys) {
      const v = snap.meta[k];
      if (typeof v !== 'string') return null;
      Object.defineProperty(meta, k, {
        value: v,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return { meta };
  } catch {
    return null;
  }
}

/**
 * Bootstrap importer for a Knolo ClaimGraph.
 * It copies nodes and edge predicates. It does not invent contradiction,
 * qualification, override, validity, or authority.
 */
export function importClaimGraph(
  input: unknown,
  options: { blockEvidence?: Record<string, CegEvidenceSelector> } = {}
):
  | { ok: true; source: CegSourceV1; diagnostics: CegDiagnostic[] }
  | { ok: false; diagnostics: CegDiagnostic[] } {
  const diagnostics: CegDiagnostic[] = [
    diagnostic(
      'info',
      'CEG_CLAIM_IMPORT_LIMITED',
      '',
      'ClaimGraph import copies structure only. It does not invent contradicts, qualifies, overrides, validity, or authority.'
    ),
  ];
  if (!isRecord(input)) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          '',
          'ClaimGraph must be an object.'
        ),
      ],
    };
  }
  if (options !== undefined && !isRecord(options)) {
    return {
      ok: false,
      diagnostics: sortDiagnostics([
        ...diagnostics,
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'options',
          'ClaimGraph import options must be an object.'
        ),
      ]),
    };
  }
  let blockEvidence: Record<string, CegEvidenceSelector> | undefined;
  if (options !== undefined) {
    const rawBlockEvidence = safeOwnField(options, 'blockEvidence');
    if (rawBlockEvidence === READ_ERROR) {
      return {
        ok: false,
        diagnostics: sortDiagnostics([
          ...diagnostics,
          diagnostic(
            'error',
            'CEG_SOURCE_INVALID',
            'options.blockEvidence',
            'ClaimGraph blockEvidence must be an object.'
          ),
        ]),
      };
    }
    if (rawBlockEvidence !== undefined) {
      if (!isRecord(rawBlockEvidence)) {
        return {
          ok: false,
          diagnostics: sortDiagnostics([
            ...diagnostics,
            diagnostic(
              'error',
              'CEG_SOURCE_INVALID',
              'options.blockEvidence',
              'ClaimGraph blockEvidence must be an object.'
            ),
          ]),
        };
      }
      blockEvidence = rawBlockEvidence as Record<string, CegEvidenceSelector>;
    }
  }
  const version = safeOwnField(input, 'version');
  const nodes = snapshotDenseArray(safeOwnField(input, 'nodes'));
  const edges = snapshotDenseArray(safeOwnField(input, 'edges'));
  if (version !== 1 || nodes === null || edges === null) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          '',
          'ClaimGraph version, nodes, or edges are missing.'
        ),
      ],
    };
  }
  const concepts: CegSourceV1['concepts'] = {};
  for (const node of nodes) {
    if (!isRecord(node)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'nodes',
          'Claim node must be an object.'
        )
      );
      continue;
    }
    const id = safeOwnField(node, 'id');
    const label = safeOwnField(node, 'label');
    if (typeof id !== 'string' || id.length === 0 || isReservedObjectKey(id)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_INVALID_IDENTIFIER',
          'nodes',
          'Claim node id is missing or reserved.'
        )
      );
      continue;
    }
    if (label === READ_ERROR) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'nodes',
          'Claim node label could not be read.'
        )
      );
      continue;
    }
    if (hasOwnProp(concepts, id)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_DUPLICATE_CONCEPT',
          `concepts.${id}`,
          `Duplicate claim node "${id}".`
        )
      );
      continue;
    }
    concepts[id] = typeof label === 'string' ? { label } : {};
  }
  const relations: CegSourceV1['relations'] = [];
  const evidence: CegSourceV1['evidence'] = {};
  const bindings: CegSourceV1['bindings'] = [];
  let unmappedEvidence = 0;
  for (const edge of edges) {
    if (!isRecord(edge)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'edges',
          'Claim edge must be an object.'
        )
      );
      continue;
    }
    const from = safeOwnField(edge, 'from');
    const p = safeOwnField(edge, 'p');
    const to = safeOwnField(edge, 'to');
    const rawEdgeEvidence = safeOwnField(edge, 'evidence');
    if (
      typeof from !== 'string' ||
      from.length === 0 ||
      isReservedObjectKey(from) ||
      typeof to !== 'string' ||
      to.length === 0 ||
      isReservedObjectKey(to) ||
      typeof p !== 'string' ||
      p.length === 0
    ) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_INVALID_RELATION',
          'edges',
          'Claim edge is missing or has reserved from, p, or to.'
        )
      );
      continue;
    }
    relations.push({ from, type: p, to });
    if (rawEdgeEvidence === READ_ERROR) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'edges',
          'Claim edge evidence could not be read.'
        )
      );
      continue;
    }
    let isEdgeEvidenceArray = false;
    try {
      isEdgeEvidenceArray = Array.isArray(rawEdgeEvidence);
    } catch {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'edges',
          'Claim edge evidence array must be dense and immutable.'
        )
      );
      continue;
    }
    if (isEdgeEvidenceArray) {
      const snappedEdgeEvidence = snapshotDenseArray(rawEdgeEvidence);
      if (snappedEdgeEvidence === null) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_SOURCE_INVALID',
            'edges',
            'Claim edge evidence array must be dense and immutable.'
          )
        );
        continue;
      }
      if (snappedEdgeEvidence.length > 0 && !blockEvidence) {
        unmappedEvidence += 1;
      }
      if (blockEvidence) {
        for (const block of snappedEdgeEvidence) {
          const key =
            typeof block === 'string'
              ? block
              : typeof block === 'number' &&
                  Number.isSafeInteger(block) &&
                  !Object.is(block, -0)
                ? String(block)
                : undefined;
          if (key === undefined) {
            unmappedEvidence += 1;
            continue;
          }
          const selector = safeOwnField(blockEvidence, key);
          if (selector === READ_ERROR) {
            diagnostics.push(
              diagnostic(
                'error',
                'CEG_SOURCE_INVALID',
                `blockEvidence.${key}`,
                'ClaimGraph blockEvidence selector is invalid.'
              )
            );
            continue;
          }
          if (selector === undefined) {
            unmappedEvidence += 1;
            continue;
          }
          const cloned = cloneValidSelector(selector);
          if (!cloned) {
            diagnostics.push(
              diagnostic(
                'error',
                'CEG_SOURCE_INVALID',
                `blockEvidence.${key}`,
                'ClaimGraph blockEvidence selector is invalid.'
              )
            );
            continue;
          }
          const alias = `block-${key}`;
          evidence[alias] = cloned;
          bindings.push({
            concept: to,
            evidence: alias,
            requirements: [],
            provenance: 'claim-graph-block',
          });
        }
      }
    }
  }
  if (unmappedEvidence > 0) {
    diagnostics.push(
      diagnostic(
        'warning',
        'CEG_CLAIM_EVIDENCE_UNMAPPED',
        'edges',
        `${unmappedEvidence} claim edges cite block indexes that were not mapped to Knowledge Image evidence.`
      )
    );
  }
  if (diagnostics.some((item) => item.severity === 'error')) {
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
      requirements: [],
    }),
    diagnostics: sortDiagnostics(diagnostics),
  };
}
