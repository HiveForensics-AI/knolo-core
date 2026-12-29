/**
 * Blind relationship activation for KAR Experiment 3.
 *
 * Inputs are the query string and the claim graph buildPack already stored.
 * This module does not read passage relation labels, fact ids, required
 * frontiers, or any hand-authored opposing query. It does not mine raw text
 * for cue words. Strategies were frozen before the run.
 *
 * A term cap of 12 matches the production expander. The all-edges ceiling is
 * a visibility diagnostic and is not an anchoring strategy.
 */

import { types } from 'node:util';

const MAX_ARRAY_LEN = 1_000_000;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_KEYS = Object.keys;
const OBJ_DEFINE_PROPERTY = Object.defineProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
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
const URL_SEARCH_PARAMS_HAS =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;
const SENTINEL_OBJ = {};

function hasBuiltinBrand(value) {
  try {
    if (ARRAY_IS_ARRAY(value)) return true;
    if (ArrayBuffer.isView(value)) return true;
    if (
      types.isNativeError(value) ||
      types.isDate(value) ||
      types.isMap(value) ||
      types.isSet(value) ||
      types.isRegExp(value) ||
      types.isPromise(value) ||
      types.isWeakMap(value) ||
      types.isWeakSet(value) ||
      types.isBoxedPrimitive(value) ||
      types.isArrayBuffer(value) ||
      types.isSharedArrayBuffer(value) ||
      types.isDataView(value) ||
      types.isTypedArray(value) ||
      types.isArgumentsObject(value) ||
      types.isGeneratorObject(value) ||
      types.isMapIterator(value) ||
      types.isSetIterator(value) ||
      types.isModuleNamespaceObject(value)
    ) {
      return true;
    }
    if (value instanceof Error) return true;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {}
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [SENTINEL_OBJ]);
      return true;
    } catch {}
  }
  if (URL_HREF) {
    try {
      REFLECT_APPLY(URL_HREF, value, []);
      return true;
    } catch {}
  }
  if (URL_SEARCH_PARAMS_HAS) {
    try {
      REFLECT_APPLY(URL_SEARCH_PARAMS_HAS, value, ['k']);
      return true;
    } catch {}
  }
  return false;
}

function isPlainRecord(value) {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

function safeIsArray(value) {
  try {
    return ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
}

function safeOwnProp(record, key) {
  try {
    return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
  } catch {
    return undefined;
  }
}

function readDenseArray(value, label) {
  if (value === null || value === undefined) return [];
  if (!safeIsArray(value)) {
    throw new TypeError(`${label} must be an array.`);
  }
  let len;
  try {
    len = value.length;
  } catch {
    throw new TypeError(`${label} length could not be read.`);
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  ) {
    throw new TypeError(`${label} has an invalid length.`);
  }
  if (len > 0) {
    let hasZero = false;
    try {
      hasZero = REFLECT_APPLY(HAS_OWN, value, [0]);
    } catch {
      throw new TypeError(`${label} threw while checking index 0.`);
    }
    if (!hasZero) {
      throw new TypeError(`${label} must not be sparse.`);
    }
  }
  if (len > MAX_ARRAY_LEN) {
    throw new RangeError(`${label} length exceeds limit ${MAX_ARRAY_LEN}.`);
  }
  const items = [];
  for (let i = 0; i < len; i += 1) {
    let hasIdx = false;
    try {
      hasIdx = REFLECT_APPLY(HAS_OWN, value, [i]);
    } catch {
      throw new TypeError(`${label} threw while checking index ${i}.`);
    }
    if (!hasIdx) {
      throw new TypeError(`${label} must not be sparse at index ${i}.`);
    }
    try {
      items.push(value[i]);
    } catch {
      throw new TypeError(`${label} threw while reading index ${i}.`);
    }
  }
  let endLen;
  try {
    endLen = value.length;
  } catch {
    throw new TypeError(`${label} length could not be re-read.`);
  }
  if (!Object.is(endLen, len)) {
    throw new TypeError(`${label} length mutated during read.`);
  }
  return items;
}

function copyNullProtoRecord(source) {
  const out = {};
  let keys;
  try {
    keys = OBJ_KEYS(source);
  } catch {
    return out;
  }
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    OBJ_DEFINE_PROPERTY(out, key, {
      value: source[key],
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return out;
}

function safeText(value) {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Object.is(value, -0) ? '0' : String(value);
  }
  if (typeof value === 'boolean') return String(value);
  return '';
}

function safeNormalize(value, normalize) {
  const out = normalize(value);
  if (typeof out !== 'string') {
    throw new TypeError('normalize must return a string.');
  }
  return out;
}

function safeTokenizeTerms(text, tokenize) {
  const raw = readDenseArray(tokenize(text), 'tokenize result');
  const out = [];
  for (let i = 0; i < raw.length; i += 1) {
    const token = raw[i];
    if (!isPlainRecord(token)) continue;
    const term = safeOwnProp(token, 'term');
    if (typeof term === 'string') out.push(term);
  }
  return out;
}

function compareCodeUnit(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function validateGraphInput(graph, label) {
  if (graph === null || graph === undefined) return null;
  if (!isPlainRecord(graph)) {
    throw new TypeError(`${label} requires a plain graph object.`);
  }
  return graph;
}

export const ACTIVATION_VERSION = 'kar-activation-blind-1';
export const TERM_CAP = 12;
export const HOP_LIMIT = 2;
export const BRIDGE_SHARED = 2;
export const BRIDGE_JACCARD = 0.5;

const STOP = new Set([
  'that',
  'with',
  'from',
  'this',
  'under',
  'when',
  'only',
  'same',
  'text',
  'copy',
  'into',
  'than',
  'then',
  'them',
  'they',
  'have',
  'been',
  'were',
  'will',
  'would',
  'could',
  'should',
  'about',
  'after',
  'before',
  'there',
  'their',
  'which',
  'where',
  'while',
  'the',
  'and',
  'for',
]);

const PREFIX_PREDICATES = ['defined_as', 'is', 'mentions', 'ref'];
const TYPED_BIDIRECTIONAL = [
  'is',
  'are',
  'defined_as',
  'except',
  'exception',
  'superseded_by',
  'supersede',
  'valid_before',
  'valid_after',
  'applies_to',
  'overrides',
  'contradicted_by',
  'qualify',
];
const TYPED_OUTGOING = ['mentions', 'ref'];

function allows(predicate, names, normalize) {
  for (const name of names) {
    if (safeNormalize(name, normalize) === predicate) return true;
  }
  return false;
}

function claimLabel(label, normalize) {
  return safeNormalize(safeText(label), normalize)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
}

function termsOf(label, tokenize, normalize) {
  return safeTokenizeTerms(claimLabel(label, normalize), tokenize);
}

function contentSet(tokens) {
  const out = new Set();
  for (const term of tokens) {
    if (term.length < 4) continue;
    if (STOP.has(term)) continue;
    out.add(term);
  }
  return out;
}

function intersects(left, right) {
  for (const term of left) if (right.has(term)) return true;
  return false;
}

function sharedCount(left, right) {
  let count = 0;
  for (const term of left) if (right.has(term)) count += 1;
  return count;
}

function jaccard(left, right) {
  const shared = sharedCount(left, right);
  const union = left.size + right.size - shared;
  return union === 0 ? 0 : shared / union;
}

function emptyResult() {
  return { terms: [], anchored: 0, edges: 0, predicates: {} };
}

function finish(terms, anchored, edges, predicates, cap = TERM_CAP) {
  const sorted = [...new Set(terms)].sort(compareCodeUnit);
  const limited = cap == null ? sorted : sorted.slice(0, cap);
  return {
    terms: limited,
    anchored,
    edges,
    predicates: copyNullProtoRecord(predicates),
  };
}

function bump(map, key) {
  if (typeof key !== 'string') return;
  map[key] = (map[key] ?? 0) + 1;
}

export function viewGraph(graph, tokenize, normalize) {
  if (typeof tokenize !== 'function' || typeof normalize !== 'function') {
    throw new TypeError('viewGraph requires tokenize and normalize functions.');
  }
  const safeGraph = validateGraphInput(graph, 'viewGraph');
  let rawNodesProp;
  let rawEdgesProp;
  if (safeGraph) {
    try {
      rawNodesProp = REFLECT_APPLY(HAS_OWN, safeGraph, ['nodes'])
        ? safeGraph.nodes
        : undefined;
      rawEdgesProp = REFLECT_APPLY(HAS_OWN, safeGraph, ['edges'])
        ? safeGraph.edges
        : undefined;
    } catch {
      throw new TypeError('viewGraph graph threw while reading nodes/edges.');
    }
  }
  const rawNodes = readDenseArray(rawNodesProp, 'graph.nodes');
  const nodes = [];
  for (let i = 0; i < rawNodes.length; i += 1) {
    const node = rawNodes[i];
    if (!isPlainRecord(node)) continue;
    const id = safeOwnProp(node, 'id');
    if (typeof id !== 'string') continue;
    const label = safeOwnProp(node, 'label');
    const norm = claimLabel(label, normalize);
    const tokens = safeTokenizeTerms(norm, tokenize);
    nodes.push({ id, label, norm, tokens, content: contentSet(tokens) });
  }
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const rawEdges = readDenseArray(rawEdgesProp, 'graph.edges');
  const edges = [];
  for (let i = 0; i < rawEdges.length; i += 1) {
    const edge = rawEdges[i];
    if (!isPlainRecord(edge)) continue;
    const id = safeOwnProp(edge, 'id');
    const from = safeOwnProp(edge, 'from');
    const to = safeOwnProp(edge, 'to');
    if (
      typeof id !== 'string' ||
      typeof from !== 'string' ||
      typeof to !== 'string'
    ) {
      continue;
    }
    const rawP = safeOwnProp(edge, 'p');
    edges.push({
      id,
      from,
      to,
      p: safeNormalize(safeText(rawP), normalize),
      fromNode: byId.get(from),
      toNode: byId.get(to),
    });
  }
  const outgoing = new Map();
  const incoming = new Map();
  for (const edge of edges) {
    const out = outgoing.get(edge.from) ?? [];
    out.push(edge);
    outgoing.set(edge.from, out);
    const inn = incoming.get(edge.to) ?? [];
    inn.push(edge);
    incoming.set(edge.to, inn);
  }
  for (const list of outgoing.values()) {
    list.sort((a, b) => compareCodeUnit(a.id, b.id));
  }
  for (const list of incoming.values()) {
    list.sort((a, b) => compareCodeUnit(a.id, b.id));
  }
  return { nodes, byId, edges, outgoing, incoming };
}

function prefixAnchorIds(queryTokens, view) {
  const qSet = new Set(queryTokens);
  const ids = new Set();
  const labelEntries = view.nodes
    .map((node) => [node.norm, node.id])
    .sort((a, b) => compareCodeUnit(a[0], b[0]) || compareCodeUnit(a[1], b[1]));
  for (const [label, id] of labelEntries) {
    if (qSet.has(label)) ids.add(id);
  }
  for (const token of [...queryTokens].sort(compareCodeUnit)) {
    for (const [label, id] of labelEntries) {
      if (label.startsWith(token)) ids.add(id);
      if (ids.size >= TERM_CAP * 4) break;
    }
    if (ids.size >= TERM_CAP * 4) break;
  }
  return ids;
}

/**
 * Mirror of expandQueryWithGraph. The run compares this string with the
 * production function and throws if they diverge.
 */
export function mirrorPrefixQuery(query, graph, tokenize, normalize) {
  if (typeof query !== 'string') {
    throw new TypeError('mirrorPrefixQuery requires a string query.');
  }
  const view = viewGraph(graph, tokenize, normalize);
  if (view.nodes.length === 0 || view.edges.length === 0) return query;
  const queryTokens = termsOf(query, tokenize, normalize);
  if (queryTokens.length === 0) return query;
  const qSet = new Set(queryTokens);
  const anchors = prefixAnchorIds(queryTokens, view);
  const extra = new Set();
  for (const nodeId of [...anchors].sort(compareCodeUnit)) {
    for (const edge of view.outgoing.get(nodeId) ?? []) {
      if (!allows(edge.p, PREFIX_PREDICATES, normalize)) continue;
      const target = edge.toNode;
      if (!target) continue;
      for (const term of target.tokens) {
        if (!qSet.has(term)) extra.add(term);
        if (extra.size >= TERM_CAP) break;
      }
      if (extra.size >= TERM_CAP) break;
    }
    if (extra.size >= TERM_CAP) break;
  }
  if (extra.size === 0) return query;
  return `${query} ${[...extra].sort(compareCodeUnit).join(' ')}`.trim();
}

function endpointActivation(view, queryContent) {
  const ids = new Set();
  const predicates = Object.create(null);
  let edges = 0;
  for (const edge of view.edges) {
    const fromHit = edge.fromNode
      ? intersects(edge.fromNode.content, queryContent)
      : false;
    const toHit = edge.toNode
      ? intersects(edge.toNode.content, queryContent)
      : false;
    if (!fromHit && !toHit) continue;
    edges += 1;
    bump(predicates, edge.p);
    ids.add(edge.from);
    ids.add(edge.to);
  }
  return { ids, edges, predicates };
}

function containsSequence(haystack, needle) {
  if (needle.length === 0 || needle.length > haystack.length) return false;
  for (let start = 0; start <= haystack.length - needle.length; start += 1) {
    let matched = true;
    for (let offset = 0; offset < needle.length; offset += 1) {
      if (haystack[start + offset] !== needle[offset]) {
        matched = false;
        break;
      }
    }
    if (matched) return true;
  }
  return false;
}

function shingles(tokens, size) {
  const out = [];
  for (let index = 0; index <= tokens.length - size; index += 1)
    out.push(tokens.slice(index, index + size));
  return out;
}

function phraseAnchorIds(queryTokens, view) {
  const phrases = [...shingles(queryTokens, 2), ...shingles(queryTokens, 3)];
  const ids = new Set();
  for (const node of view.nodes) {
    const labelPhrases = [
      ...shingles(node.tokens, 2),
      ...shingles(node.tokens, 3),
    ];
    const labelInQuery = labelPhrases.some((phrase) =>
      containsSequence(queryTokens, phrase)
    );
    const queryInLabel = phrases.some((phrase) =>
      containsSequence(node.tokens, phrase)
    );
    if (labelInQuery || queryInLabel) ids.add(node.id);
  }
  return ids;
}

function termsFrom(ids, view) {
  const terms = [];
  for (const id of [...ids].sort(compareCodeUnit)) {
    const node = view.byId.get(id);
    if (!node) continue;
    terms.push(...node.tokens);
  }
  return terms;
}

function typedActivation(view, queryTokens, queryContent, normalize) {
  const ids = new Set();
  const predicates = Object.create(null);
  let edges = 0;
  const prefix = prefixAnchorIds(queryTokens, view);
  for (const edge of view.edges) {
    const fromAnchored =
      prefix.has(edge.from) ||
      (edge.fromNode ? intersects(edge.fromNode.content, queryContent) : false);
    const toAnchored =
      prefix.has(edge.to) ||
      (edge.toNode ? intersects(edge.toNode.content, queryContent) : false);
    if (allows(edge.p, TYPED_BIDIRECTIONAL, normalize)) {
      if (!fromAnchored && !toAnchored) continue;
      edges += 1;
      bump(predicates, edge.p);
      if (fromAnchored) ids.add(edge.to);
      if (toAnchored) ids.add(edge.from);
      continue;
    }
    if (allows(edge.p, TYPED_OUTGOING, normalize) && fromAnchored) {
      edges += 1;
      bump(predicates, edge.p);
      ids.add(edge.to);
    }
  }
  return { ids, edges, predicates };
}

function bridgeActivation(view, queryContent) {
  const anchors = new Set(
    view.nodes
      .filter((node) => intersects(node.content, queryContent))
      .map((node) => node.id)
  );
  const ids = new Set();
  const predicates = Object.create(null);
  let edges = 0;
  for (const edge of view.edges) {
    const subject = edge.fromNode;
    const object = edge.toNode;
    if (!subject || !object) continue;
    if (anchors.has(subject.id)) continue;
    if (intersects(subject.content, queryContent)) continue;
    let linked = false;
    for (const anchorId of anchors) {
      const anchor = view.byId.get(anchorId);
      if (!anchor || anchor.id === object.id) continue;
      if (
        sharedCount(object.content, anchor.content) >= BRIDGE_SHARED ||
        jaccard(object.content, anchor.content) >= BRIDGE_JACCARD
      ) {
        linked = true;
        break;
      }
    }
    if (!linked) continue;
    edges += 1;
    bump(predicates, edge.p);
    ids.add(subject.id);
  }
  return { ids, edges, predicates, anchored: anchors.size };
}

function twoHopIds(view, seeds, normalize) {
  const visited = new Set(seeds);
  let frontier = [...seeds].sort(compareCodeUnit);
  let edges = 0;
  const predicates = Object.create(null);
  for (let hop = 0; hop < HOP_LIMIT; hop += 1) {
    const next = [];
    for (const id of frontier) {
      for (const edge of view.outgoing.get(id) ?? []) {
        if (!allows(edge.p, PREFIX_PREDICATES, normalize)) continue;
        edges += 1;
        bump(predicates, edge.p);
        if (visited.has(edge.to)) continue;
        visited.add(edge.to);
        next.push(edge.to);
      }
    }
    frontier = next.sort(compareCodeUnit);
  }
  return { ids: visited, edges, predicates };
}

export function activateAll(query, graph, tokenize, normalize) {
  if (typeof query !== 'string') {
    throw new TypeError('activateAll requires a string query.');
  }
  const view = viewGraph(graph, tokenize, normalize);
  const queryTokens = termsOf(query, tokenize, normalize);
  const querySet = new Set(queryTokens);
  const queryContent = contentSet(queryTokens);
  const emit = (terms) =>
    terms.filter(
      (term) => !querySet.has(term) && term.length >= 4 && !STOP.has(term)
    );

  const prefixIds = prefixAnchorIds(queryTokens, view);
  const endpoint = endpointActivation(view, queryContent);
  const phraseIds = phraseAnchorIds(queryTokens, view);
  const reverseIds = new Set();
  const reversePredicates = Object.create(null);
  let reverseEdges = 0;
  for (const id of prefixIds) {
    for (const edge of view.incoming.get(id) ?? []) {
      if (!allows(edge.p, PREFIX_PREDICATES, normalize)) continue;
      reverseEdges += 1;
      bump(reversePredicates, edge.p);
      reverseIds.add(edge.from);
    }
  }
  const twoHopSeeds = new Set([...prefixIds, ...endpoint.ids]);
  const twoHop = twoHopIds(view, twoHopSeeds, normalize);
  const bridge = bridgeActivation(view, queryContent);
  const typed = typedActivation(view, queryTokens, queryContent, normalize);
  const ceilingIds = new Set();
  const ceilingPredicates = Object.create(null);
  for (const edge of view.edges) {
    bump(ceilingPredicates, edge.p);
    ceilingIds.add(edge.from);
    ceilingIds.add(edge.to);
  }

  return {
    endpoint: finish(
      emit(termsFrom(endpoint.ids, view)),
      endpoint.ids.size,
      endpoint.edges,
      endpoint.predicates
    ),
    phrase: finish(
      emit(termsFrom(phraseIds, view)),
      phraseIds.size,
      view.edges.filter(
        (edge) => phraseIds.has(edge.from) || phraseIds.has(edge.to)
      ).length,
      Object.create(null)
    ),
    reverse: finish(
      emit(termsFrom(reverseIds, view)),
      prefixIds.size,
      reverseEdges,
      reversePredicates
    ),
    twohop: finish(
      emit(termsFrom(twoHop.ids, view)),
      twoHopSeeds.size,
      twoHop.edges,
      twoHop.predicates
    ),
    bridge: finish(
      emit(termsFrom(bridge.ids, view)),
      bridge.anchored,
      bridge.edges,
      bridge.predicates
    ),
    typed: finish(
      emit(termsFrom(typed.ids, view)),
      typed.ids.size,
      typed.edges,
      typed.predicates
    ),
    ceiling: finish(
      emit(termsFrom(ceilingIds, view)),
      ceilingIds.size,
      view.edges.length,
      ceilingPredicates,
      null
    ),
  };
}

export function graphInventory(graph) {
  const safeGraph = validateGraphInput(graph, 'graphInventory');
  let rawNodesProp;
  let rawEdgesProp;
  if (safeGraph) {
    try {
      rawNodesProp = REFLECT_APPLY(HAS_OWN, safeGraph, ['nodes'])
        ? safeGraph.nodes
        : undefined;
      rawEdgesProp = REFLECT_APPLY(HAS_OWN, safeGraph, ['edges'])
        ? safeGraph.edges
        : undefined;
    } catch {
      throw new TypeError(
        'graphInventory graph threw while reading nodes/edges.'
      );
    }
  }
  const predicates = Object.create(null);
  const nodes = readDenseArray(rawNodesProp, 'graph.nodes');
  const edges = readDenseArray(rawEdgesProp, 'graph.edges');
  for (let i = 0; i < edges.length; i += 1) {
    const edge = edges[i];
    if (isPlainRecord(edge)) {
      bump(predicates, safeText(safeOwnProp(edge, 'p')));
    }
  }
  return {
    nodes: nodes.length,
    edges: edges.length,
    predicates: copyNullProtoRecord(predicates),
  };
}

export function expandedQuery(query, terms) {
  if (typeof query !== 'string') {
    throw new TypeError('expandedQuery requires a string query.');
  }
  if (terms === null || terms === undefined) return query;
  const safeTerms = readDenseArray(terms, 'expandedQuery terms');
  if (safeTerms.length === 0) return query;
  const filtered = safeTerms.filter(
    (t) => typeof t === 'string' && t.length > 0
  );
  if (filtered.length === 0) return query;
  return `${query} ${filtered.join(' ')}`.trim();
}

export function selfTestActivation(tokenize, normalize) {
  const graph = {
    nodes: [
      { id: 'q', label: 'customer policy' },
      { id: 'near', label: 'customer binder manual' },
      { id: 'obj', label: 'binder manual shelf' },
      { id: 'weak', label: 'alpha marker' },
      { id: 'far', label: 'warehouse pallet' },
      { id: 'far2', label: 'crate barcode' },
      { id: 'typed', label: 'ledger column' },
    ],
    edges: [
      { id: 'e-near', from: 'q', p: 'is', to: 'near' },
      { id: 'e-bridge', from: 'weak', p: 'is', to: 'obj' },
      { id: 'e-far', from: 'far', p: 'is', to: 'far2' },
      { id: 'e-typed', from: 'q', p: 'contradicted_by', to: 'typed' },
    ],
  };
  const query = 'customer cancel';
  const result = activateAll(query, graph, tokenize, normalize);
  const mirror = mirrorPrefixQuery(query, graph, tokenize, normalize);
  if (!mirror.includes('binder') || !mirror.includes('manual'))
    throw new Error('Prefix mirror missed the outgoing definition');
  if (mirror.includes('ledger'))
    throw new Error('Prefix mirror walked a predicate it does not permit');
  if (result.endpoint.terms.includes('crate'))
    throw new Error('Endpoint overlap activated a disconnected edge');
  if (!result.endpoint.terms.includes('binder'))
    throw new Error('Endpoint overlap missed a query-overlapping edge');
  if (result.phrase.terms.length !== 0)
    throw new Error('Phrase anchors fired without a shared phrase');
  if (!result.reverse.terms.includes('policy'))
    throw new Error('Reverse walk missed the subject of an incoming edge');
  if (result.reverse.terms.includes('crate'))
    throw new Error('Reverse walk reached a disconnected edge');
  if (
    !result.bridge.terms.includes('alpha') ||
    !result.bridge.terms.includes('marker')
  ) {
    throw new Error('Bridge did not emit the weakly related subject');
  }
  if (result.bridge.terms.includes('crate'))
    throw new Error('Bridge activated the disconnected edge');
  if (!result.typed.terms.includes('ledger'))
    throw new Error('Typed rule missed contradicted_by');
  if (!result.twohop.terms.includes('binder'))
    throw new Error('Two-hop missed the first definition');
  if (result.twohop.terms.includes('crate'))
    throw new Error('Two-hop reached a disconnected component');
  if (
    !result.ceiling.terms.includes('crate') ||
    !result.ceiling.terms.includes('warehouse')
  ) {
    throw new Error('Ceiling dropped a stored edge');
  }
}
