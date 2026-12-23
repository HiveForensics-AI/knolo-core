import type { BuildInputDoc } from '../builder.js';
import {
  canonicalEvidence,
  computeEdgeId,
  computeNodeId,
  finalizeGraph,
  normalizeClaimLabel,
} from './claim_graph.js';
import type { ClaimEdge, ClaimGraph, ClaimNode } from './claim_graph.js';
function cmpStr(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

const DEF_RE = /^([A-Za-z0-9 _-]{2,80})\s+(is|are)\s+(.{2,120})[.?!]/;
const MD_LINK_RE = /\[([^\]]{1,200})\]\(([^)\s]{1,200})\)/g;
const WIKI_RE = /\[\[([^\]]{1,200})\]\]/g;
const HEADING_RE = /^(#{1,3})\s+(.+)$/gm;
const STOPWORDS = new Set([
  'a',
  'an',
  'and',
  'or',
  'the',
  'it',
  'they',
  'this',
  'that',
  'these',
  'those',
]);

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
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
  Symbol.toStringTag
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

function ownField(value: Record<string, unknown>, key: string): unknown {
  return REFLECT_APPLY(HAS_OWN, value, [key]) ? value[key] : undefined;
}

export function buildClaimGraph(
  docs: BuildInputDoc[],
  opts: { maxEdgesPerDoc?: number } = {}
): ClaimGraph {
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(docs);
  } catch {
    isArr = false;
  }
  if (!isArr) {
    throw new TypeError('buildClaimGraph docs must be an array.');
  }
  if (!isPlainRecord(opts)) {
    throw new TypeError('buildClaimGraph options must be a plain object.');
  }
  const rawMaxEdges = ownField(opts, 'maxEdgesPerDoc');
  let maxEdgesPerDoc = 500;
  if (rawMaxEdges !== undefined) {
    if (
      typeof rawMaxEdges !== 'number' ||
      !Number.isSafeInteger(rawMaxEdges) ||
      rawMaxEdges < 1 ||
      Object.is(rawMaxEdges, -0)
    ) {
      throw new RangeError(
        'buildClaimGraph maxEdgesPerDoc must be a positive safe integer.'
      );
    }
    maxEdgesPerDoc = rawMaxEdges;
  }

  const docLen = docs.length;
  if (
    typeof docLen !== 'number' ||
    !Number.isSafeInteger(docLen) ||
    docLen < 0 ||
    Object.is(docLen, -0)
  ) {
    throw new RangeError('buildClaimGraph docs length is invalid.');
  }

  const snapDocs: Array<{ id?: string; heading?: string; text: string }> = [];
  for (let i = 0; i < docLen; i++) {
    if (!REFLECT_APPLY(HAS_OWN, docs, [i])) {
      throw new TypeError('buildClaimGraph docs must be a dense array.');
    }
    const rawDoc = docs[i];
    if (docs.length !== docLen) {
      throw new TypeError(
        'buildClaimGraph docs array mutated during snapshot.'
      );
    }
    if (!isPlainRecord(rawDoc)) {
      throw new TypeError('Each buildClaimGraph doc must be a plain object.');
    }
    const text = ownField(rawDoc, 'text');
    const id = ownField(rawDoc, 'id');
    const heading = ownField(rawDoc, 'heading');
    if (docs.length !== docLen) {
      throw new TypeError(
        'buildClaimGraph docs array mutated during snapshot.'
      );
    }
    if (typeof text !== 'string') {
      throw new TypeError(
        'Each buildClaimGraph doc must have an own string text.'
      );
    }
    if (id !== undefined && typeof id !== 'string') {
      throw new TypeError(
        'buildClaimGraph doc.id must be a string when provided.'
      );
    }
    if (heading !== undefined && typeof heading !== 'string') {
      throw new TypeError(
        'buildClaimGraph doc.heading must be a string when provided.'
      );
    }
    snapDocs.push({ id, heading, text });
  }

  const nodeById = new Map<string, ClaimNode>();
  const edgeById = new Map<string, ClaimEdge>();

  for (let i = 0; i < snapDocs.length; i++) {
    const doc = snapDocs[i];
    const docLabel = normalizeLabel(doc.id || doc.heading || `doc_${i}`);
    const local: ClaimEdge[] = [];

    for (const m of doc.text.matchAll(MD_LINK_RE)) {
      addEdge(
        local,
        nodeById,
        normalizeLabel(m[1]),
        'ref',
        normalizeLabel(m[2]),
        [i]
      );
    }

    for (const m of doc.text.matchAll(WIKI_RE)) {
      addEdge(local, nodeById, docLabel, 'mentions', normalizeLabel(m[1]), [i]);
    }

    const headingMatches = Array.from(doc.text.matchAll(HEADING_RE));
    for (const h of headingMatches) {
      const headingLabel = normalizeLabel(h[2] || '');
      const headingStart = h.index ?? 0;
      const sentence = firstSentenceAfter(doc.text, headingStart + h[0].length);
      if (sentence) {
        addEdge(
          local,
          nodeById,
          headingLabel,
          'defined_as',
          normalizeLabel(sentence),
          [i]
        );
      }
    }

    for (const sentence of splitSentences(doc.text)) {
      const m = sentence.match(DEF_RE);
      if (!m) continue;
      const subject = normalizeLabel(m[1]);
      if (!subject || isStopwordOnly(subject)) continue;
      const objectSnippet = normalizeLabel(m[3]);
      addEdge(local, nodeById, subject, 'is', objectSnippet, [i]);
    }

    local.sort((a, b) => cmpStr(a.id, b.id));
    for (const edge of local.slice(0, maxEdgesPerDoc)) {
      const existing = edgeById.get(edge.id);
      if (existing) {
        existing.evidence = canonicalEvidence([
          ...(existing.evidence ?? []),
          ...(edge.evidence ?? []),
        ]);
      } else {
        edgeById.set(edge.id, edge);
      }
    }
  }

  return finalizeGraph({
    version: 1,
    nodes: [...nodeById.values()],
    edges: [...edgeById.values()],
  });
}

function addEdge(
  local: ClaimEdge[],
  nodeById: Map<string, ClaimNode>,
  fromLabel: string,
  p: string,
  toLabel: string,
  evidence: number[]
): void {
  if (!fromLabel || !toLabel) return;
  const fromId = ensureNode(nodeById, fromLabel);
  const toId = ensureNode(nodeById, toLabel);
  const edgeEvidence = canonicalEvidence(evidence);
  const id = computeEdgeId(fromId, p, toId, edgeEvidence);
  local.push({ id, from: fromId, p, to: toId, evidence: edgeEvidence });
}

function ensureNode(nodeById: Map<string, ClaimNode>, label: string): string {
  const id = computeNodeId(label);
  if (!nodeById.has(id)) nodeById.set(id, { id, label });
  return id;
}

function normalizeLabel(input: string): string {
  return normalizeClaimLabel(input, 200);
}

function splitSentences(text: string): string[] {
  return text
    .replace(/\r\n/g, '\n')
    .split(/(?<=[.?!])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function firstSentenceAfter(text: string, startIdx: number): string {
  const nl = text.indexOf('\n', startIdx);
  if (nl === -1) return '';
  let bodyStart = nl + 1;
  while (
    bodyStart < text.length &&
    (text[bodyStart] === '\r' || text[bodyStart] === '\n')
  ) {
    bodyStart += 1;
  }
  const window = text.slice(bodyStart, bodyStart + 512).trimStart();
  if (!window) return '';
  const first = splitSentences(window)[0] ?? '';
  return first.slice(0, 240);
}

function isStopwordOnly(subject: string): boolean {
  const words = subject.split(/\s+/).filter(Boolean);
  return words.length > 0 && words.every((w) => STOPWORDS.has(w));
}
