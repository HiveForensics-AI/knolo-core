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

// The subject is lazy so it ends at the first "is" or "are". A greedy subject
// would run on to the last one: "Paris is a city that is in France." gave the
// subject "Paris is a city that".
const DEF_RE = /^([A-Za-z0-9 _-]{2,80}?)\s+(is|are)\s+(.{2,120})[.?!]/;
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
const NOOP = (): void => {};
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJECT_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const FINALIZATION_REGISTRY_PROBE: object = {};
const REGEXP_EXEC = RegExp.prototype.exec;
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
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;

function hasOwn(value: object, key: PropertyKey): boolean {
  return HAS_OWN.call(value, key);
}

function ownField(record: Record<string, unknown>, key: string): unknown {
  return hasOwn(record, key) ? record[key] : undefined;
}

function hasErrorBrand(value: object): boolean {
  if (typeof ERROR_IS_ERROR === 'function') {
    return ERROR_IS_ERROR(value);
  }
  if (hasOwn(value, Symbol.toStringTag)) return false;
  const proto = Object.getPrototypeOf(value);
  if (
    proto !== null &&
    proto !== Object.prototype &&
    Symbol.toStringTag in value
  )
    return false;
  try {
    return OBJECT_TO_STRING.call(value) === '[object Error]';
  } catch {
    return true;
  }
}

function hasExoticBrand(value: object): boolean {
  if (hasOwn(value, Symbol.toStringTag)) return true;
  if (hasErrorBrand(value)) return true;
  try {
    const tag = OBJECT_TO_STRING.call(value);
    if (tag !== '[object Object]') return true;
  } catch {
    return true;
  }
  if (TYPED_ARRAY_TAG) {
    try {
      if (TYPED_ARRAY_TAG.call(value) !== undefined) return true;
    } catch {
      // Non-TypedArray throws or returns undefined.
    }
  }
  try {
    DATE_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Date */
  }
  try {
    MAP_HAS.call(value, undefined);
    return true;
  } catch {
    /* not Map */
  }
  try {
    SET_HAS.call(value, undefined);
    return true;
  } catch {
    /* not Set */
  }
  try {
    WEAK_MAP_HAS.call(value, value);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    WEAK_SET_HAS.call(value, value);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    REGEXP_EXEC.call(value, '');
    return true;
  } catch {
    /* not RegExp */
  }
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return true;
  } catch {
    /* not Promise */
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (DATA_VIEW_BYTE_LENGTH) {
    try {
      DATA_VIEW_BYTE_LENGTH.call(value);
      return true;
    } catch {
      /* not DataView */
    }
  }
  try {
    BOOLEAN_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Boolean */
  }
  try {
    NUMBER_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Number */
  }
  try {
    STRING_VALUE_OF.call(value);
    return true;
  } catch {
    /* not String */
  }
  try {
    SYMBOL_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Symbol */
  }
  if (BIGINT_VALUE_OF) {
    try {
      BIGINT_VALUE_OF.call(value);
      return true;
    } catch {
      /* not BigInt */
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      WEAK_REF_DEREF.call(value);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, FINALIZATION_REGISTRY_PROBE);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return false;
  return !hasExoticBrand(value);
}

export function buildClaimGraph(
  docs: BuildInputDoc[],
  opts: { maxEdgesPerDoc?: number } = {}
): ClaimGraph {
  if (!Array.isArray(docs)) {
    throw new TypeError('Claim graph docs must be an array.');
  }
  if (!isPlainObject(opts)) {
    throw new TypeError('Claim graph options must be a plain object.');
  }
  const rawMaxEdges = ownField(opts, 'maxEdgesPerDoc');
  let maxEdgesPerDoc = 500;
  if (rawMaxEdges !== undefined) {
    if (
      typeof rawMaxEdges !== 'number' ||
      !Number.isSafeInteger(rawMaxEdges) ||
      rawMaxEdges < 1
    ) {
      throw new RangeError(
        'Claim graph maxEdgesPerDoc must be a positive safe integer.'
      );
    }
    maxEdgesPerDoc = rawMaxEdges;
  }

  const docCount = docs.length;
  const snapshots: Array<{ text: string; id?: string; heading?: string }> = [];
  for (let i = 0; i < docCount; i++) {
    if (docs.length !== docCount) {
      throw new TypeError('Claim graph docs array mutated during traversal.');
    }
    if (!hasOwn(docs, i)) {
      throw new TypeError('Claim graph docs must not contain sparse holes.');
    }
    const doc = docs[i];
    if (!isPlainObject(doc)) {
      throw new TypeError('Each claim graph doc must be a plain object.');
    }
    const text = ownField(doc, 'text');
    if (typeof text !== 'string') {
      throw new TypeError('Each claim graph doc must have an own string text.');
    }
    const id = ownField(doc, 'id');
    if (id !== undefined && typeof id !== 'string') {
      throw new TypeError('Claim graph doc id must be a string when provided.');
    }
    const heading = ownField(doc, 'heading');
    if (heading !== undefined && typeof heading !== 'string') {
      throw new TypeError(
        'Claim graph doc heading must be a string when provided.'
      );
    }
    snapshots.push({ text, id, heading });
  }
  if (docs.length !== docCount) {
    throw new TypeError('Claim graph docs array mutated during traversal.');
  }

  const nodeById = new Map<string, ClaimNode>();
  const edgeById = new Map<string, ClaimEdge>();

  for (let i = 0; i < snapshots.length; i++) {
    const doc = snapshots[i];
    const text = doc.text;
    const docLabel = normalizeLabel(doc.id || doc.heading || `doc_${i}`);
    const local: ClaimEdge[] = [];

    for (const m of text.matchAll(MD_LINK_RE)) {
      addEdge(
        local,
        nodeById,
        normalizeLabel(m[1]),
        'ref',
        normalizeLabel(m[2]),
        [i]
      );
    }

    for (const m of text.matchAll(WIKI_RE)) {
      addEdge(local, nodeById, docLabel, 'mentions', normalizeLabel(m[1]), [i]);
    }

    const headingMatches = Array.from(text.matchAll(HEADING_RE));
    for (const h of headingMatches) {
      const headingLabel = normalizeLabel(h[2] || '');
      const headingStart = h.index ?? 0;
      const sentence = firstSentenceAfter(text, headingStart + h[0].length);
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

    for (const sentence of splitSentences(text)) {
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

// Headings, table rows, quotes, code fences, and rules. A list item can go on in the next line.
const BLOCK_LINE_RE = /^\s*(?:#{1,6}\s|>|```|~~~|[-=*_]{3,}\s*$)|\|/;
const LIST_ITEM_RE = /^\s*(?:[-*+]|\d{1,9}[.)])\s/;

/** Keeps "\n" only between Markdown blocks. A line break inside a paragraph becomes a space. */
function joinParagraphLines(text: string): string {
  let fenced = false;
  let paragraph = false;
  const joined = text.replace(/\r\n/g, '\n').split('\n').map((line) => {
    const block = line.trim().length === 0 || BLOCK_LINE_RE.test(line);
    // Code is not joined, and "\r" does not end the block.
    const gap = fenced ? '\r' : paragraph && !block && !LIST_ITEM_RE.test(line) ? ' ' : '\n';
    if (/^\s*(?:```|~~~)/.test(line)) fenced = !fenced;
    paragraph = !fenced && !block;
    return gap + line;
  });
  return joined.join('').slice(1);
}

function splitSentences(text: string): string[] {
  return joinParagraphLines(text)
    .split(/(?<=[.?!])\s+|\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function sliceUtf16Safe(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  const before = text.charCodeAt(maxLen - 1);
  const after = text.charCodeAt(maxLen);
  const splitsPair =
    before >= 0xd800 && before <= 0xdbff && after >= 0xdc00 && after <= 0xdfff;
  return text.slice(0, splitsPair ? maxLen - 1 : maxLen);
}

function firstSentenceAfter(text: string, startIdx: number): string {
  const tail = text
    .slice(startIdx)
    .replace(/^[^\n]*\n+/, '')
    .trim();
  if (!tail) return '';
  const first = tail.replace(/\r\n/g, '\n').split(/(?<=[.?!])\s+/, 1)[0];
  return sliceUtf16Safe(first, 240);
}

function isStopwordOnly(subject: string): boolean {
  const words = subject.split(/\s+/).filter(Boolean);
  return words.length > 0 && words.every((w) => STOPWORDS.has(w));
}
