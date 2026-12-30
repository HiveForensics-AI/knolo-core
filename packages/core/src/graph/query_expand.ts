import { normalize, tokenize } from '../tokenize.js';
import type { Pack } from '../pack.runtime.js';
import { expandLabelToTerms } from './claim_graph.js';

export type GraphQueryExpandOptions = {
  maxExtraTerms?: number;
  predicates?: string[];
};

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;
const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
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
const URL_HREF =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const URL_SEARCH_PARAMS_TO_STRING =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.toString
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
const DOM_EXCEPTION_NAME =
  typeof DOMException === 'function'
    ? Object.getOwnPropertyDescriptor(DOMException.prototype, 'name')?.get
    : undefined;
const BOXED_VALUE_OF_FNS = [
  String.prototype.valueOf,
  Number.prototype.valueOf,
  Boolean.prototype.valueOf,
  Symbol.prototype.valueOf,
  ...(typeof BigInt === 'function' ? [BigInt.prototype.valueOf] : []),
];
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

const NODE_UTIL_TYPES = (() => {
  try {
    const proc = (
      globalThis as {
        process?: {
          getBuiltinModule?: (id: string) => {
            types?: {
              isNativeError?: (v: unknown) => boolean;
              isGeneratorObject?: (v: unknown) => boolean;
              isMapIterator?: (v: unknown) => boolean;
              isSetIterator?: (v: unknown) => boolean;
              isModuleNamespaceObject?: (v: unknown) => boolean;
              isExternal?: (v: unknown) => boolean;
              isArgumentsObject?: (v: unknown) => boolean;
            };
          };
        };
      }
    ).process;
    return typeof proc?.getBuiltinModule === 'function'
      ? proc.getBuiltinModule('node:util')?.types
      : undefined;
  } catch {
    return undefined;
  }
})();

function compareCodeUnits(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function hasOwn(value: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(HAS_OWN, value, [key]);
}

function hasBuiltinBrand(value: object): boolean {
  if (NODE_UTIL_TYPES) {
    try {
      if (
        NODE_UTIL_TYPES.isNativeError?.(value) ||
        NODE_UTIL_TYPES.isGeneratorObject?.(value) ||
        NODE_UTIL_TYPES.isMapIterator?.(value) ||
        NODE_UTIL_TYPES.isSetIterator?.(value) ||
        NODE_UTIL_TYPES.isModuleNamespaceObject?.(value) ||
        NODE_UTIL_TYPES.isExternal?.(value) ||
        NODE_UTIL_TYPES.isArgumentsObject?.(value)
      ) {
        return true;
      }
    } catch {
      return true;
    }
  }
  try {
    if (hasOwn(value, Symbol.toStringTag)) return true;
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
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined) {
        return true;
      }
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
    URL_HREF,
    URL_SEARCH_PARAMS_TO_STRING,
    ABORT_SIGNAL_ABORTED,
    ABORT_CONTROLLER_SIGNAL,
    BLOB_SIZE,
    TEXT_ENCODER_ENCODING,
    TEXT_DECODER_ENCODING,
    DOM_EXCEPTION_NAME,
    ...BOXED_VALUE_OF_FNS,
  ]) {
    if (!fn) continue;
    try {
      REFLECT_APPLY(fn, value, []);
      return true;
    } catch {
      /* not exotic built-in */
    }
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

function readMaxExtraTerms(opts: Record<string, unknown>): number {
  let hasField = false;
  let value: unknown;
  try {
    hasField = hasOwn(opts, 'maxExtraTerms');
    value = hasField ? opts.maxExtraTerms : undefined;
  } catch {
    throw new RangeError('Invalid maxExtraTerms option.');
  }
  if (!hasField || value === undefined) {
    return 12;
  }
  if (typeof value !== 'number' || Object.is(value, -0)) {
    throw new RangeError('Invalid maxExtraTerms option.');
  }
  if (!Number.isFinite(value)) {
    return 12;
  }
  if (!Number.isSafeInteger(value)) {
    throw new RangeError('Invalid maxExtraTerms option.');
  }
  return value < 1 ? 1 : value;
}

function readPredicates(opts: Record<string, unknown>): Set<string> {
  let hasField = false;
  let raw: unknown;
  try {
    hasField = hasOwn(opts, 'predicates');
    raw = hasField ? opts.predicates : undefined;
  } catch {
    throw new TypeError('predicates option must be an array of strings.');
  }
  if (!hasField || raw === undefined) {
    return new Set(
      ['defined_as', 'is', 'mentions', 'ref'].map((p) => normalize(p))
    );
  }
  let isArr = false;
  try {
    isArr = Array.isArray(raw);
  } catch {
    isArr = false;
  }
  if (!isArr) {
    throw new TypeError('predicates option must be an array of strings.');
  }
  const arr = raw as unknown[];
  let len: unknown;
  try {
    len = arr.length;
  } catch {
    throw new TypeError('predicates option must be an array of strings.');
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  ) {
    throw new TypeError('predicates option must be an array of strings.');
  }
  if (len > 0) {
    let keyCount = 0;
    try {
      keyCount = Object.keys(arr).length;
    } catch {
      throw new TypeError('predicates option must contain only strings.');
    }
    if (keyCount < len) {
      throw new TypeError('predicates option must contain only strings.');
    }
  }
  const out = new Set<string>();
  for (let i = 0; i < len; i += 1) {
    let hasItem = false;
    let item: unknown;
    try {
      hasItem = hasOwn(arr, i);
      item = hasItem ? arr[i] : undefined;
    } catch {
      throw new TypeError('predicates option must contain only strings.');
    }
    if (!hasItem || typeof item !== 'string') {
      throw new TypeError('predicates option must contain only strings.');
    }
    out.add(normalize(item));
  }
  try {
    if (!Object.is(arr.length, len)) {
      throw new TypeError('predicates option must be an array of strings.');
    }
  } catch (error) {
    if (error instanceof TypeError) throw error;
    throw new TypeError('predicates option must be an array of strings.');
  }
  return out;
}

export function expandQueryWithGraph(
  pack: Pack,
  queryString: string,
  opts: GraphQueryExpandOptions = {}
): string {
  if (!isPlainObject(opts)) {
    throw new TypeError('Graph query expansion options must be an object.');
  }
  const maxExtraTerms = readMaxExtraTerms(opts);
  const predicates = readPredicates(opts);
  if (typeof queryString !== 'string') {
    throw new TypeError('Query string must be a string.');
  }
  const graph = pack?.claimGraph;
  if (!graph || graph.nodes.length === 0 || graph.edges.length === 0)
    return queryString;

  const qTokens = tokenize(queryString).map((t) => t.term);
  if (qTokens.length === 0) return queryString;

  const qSet = new Set(qTokens);
  const candidateNodeIds = new Set<string>();
  const rawLabelToId = graph.index?.labelToId;
  const labelEntries: [string, string][] = [];
  if (isPlainObject(rawLabelToId)) {
    try {
      for (const labelNorm of Object.keys(rawLabelToId)) {
        const nodeId = rawLabelToId[labelNorm];
        if (typeof nodeId === 'string') {
          labelEntries.push([labelNorm, nodeId]);
        }
      }
    } catch {
      // Ignore malformed index entries.
    }
    labelEntries.sort((a, b) => compareCodeUnits(a[0], b[0]));
  }

  for (const [labelNorm, nodeId] of labelEntries) {
    if (qSet.has(labelNorm)) candidateNodeIds.add(nodeId);
  }
  for (const token of [...qTokens].sort(compareCodeUnits)) {
    for (const [labelNorm, nodeId] of labelEntries) {
      if (labelNorm.startsWith(token)) candidateNodeIds.add(nodeId);
      if (candidateNodeIds.size >= maxExtraTerms * 4) break;
    }
    if (candidateNodeIds.size >= maxExtraTerms * 4) break;
  }

  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
  const edgeById = new Map(graph.edges.map((e) => [e.id, e]));
  const rawOutIdx = graph.index?.out;
  const outIdx = isPlainObject(rawOutIdx) ? rawOutIdx : null;
  const extraTerms = new Set<string>();

  const sortedNodeIds = [...candidateNodeIds].sort(compareCodeUnits);
  for (const nodeId of sortedNodeIds) {
    let rawEdgeIds: unknown;
    try {
      rawEdgeIds =
        outIdx !== null && hasOwn(outIdx, nodeId) ? outIdx[nodeId] : undefined;
    } catch {
      rawEdgeIds = undefined;
    }
    let isEdgeArr = false;
    try {
      isEdgeArr = Array.isArray(rawEdgeIds);
    } catch {
      isEdgeArr = false;
    }
    const edgeIds: string[] = [];
    if (isEdgeArr) {
      try {
        const arr = rawEdgeIds as unknown[];
        const len = arr.length;
        if (
          typeof len === 'number' &&
          Number.isSafeInteger(len) &&
          len >= 0 &&
          !Object.is(len, -0)
        ) {
          for (const key of Object.keys(arr)) {
            const idx = Number(key);
            if (
              !Number.isInteger(idx) ||
              idx < 0 ||
              idx >= len ||
              String(idx) !== key
            ) {
              continue;
            }
            const edgeId = arr[idx];
            if (typeof edgeId === 'string') edgeIds.push(edgeId);
          }
          edgeIds.sort(compareCodeUnits);
        }
      } catch {
        // Ignore hostile edge list.
      }
    }
    for (const edgeId of edgeIds) {
      const edge = edgeById.get(edgeId);
      if (!edge || !predicates.has(normalize(edge.p))) continue;
      const target = nodeById.get(edge.to);
      if (!target) continue;
      for (const term of expandLabelToTerms(target.label)) {
        if (!qSet.has(term)) extraTerms.add(term);
        if (extraTerms.size >= maxExtraTerms) break;
      }
      if (extraTerms.size >= maxExtraTerms) break;
    }
    if (extraTerms.size >= maxExtraTerms) break;
  }

  if (extraTerms.size === 0) return queryString;
  return `${queryString} ${[...extraTerms].sort(compareCodeUnits).join(' ')}`.trim();
}
