/**
 * S1 deterministic semantic compiler and the S0 projection of the production
 * claim graph. Compilation sees documents only. It does not see a query.
 */

import { types as NODE_UTIL_TYPES } from 'node:util';
import {
  CONCEPTS,
  CUE_PHRASES,
  NEGATION_PREFIXES,
  RELATIONS,
  buildLexiconIndex,
  COMPILER_VERSION,
} from './lexicon.mjs';

const INDEX = buildLexiconIndex();
const RELATION_SET = new Set(RELATIONS);

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const NON_EXOTIC_CACHE = new WeakSet();
const REGISTRY_TOKEN = {};

const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINAL_REG_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const URL_HREF_GET =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const URL_SEARCH_PARAMS_TO_STRING =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.toString
    : undefined;
const DOM_EXCEPTION_NAME_GET =
  typeof DOMException === 'function'
    ? Object.getOwnPropertyDescriptor(DOMException.prototype, 'name')?.get
    : undefined;
const ABORT_CONTROLLER_SIGNAL_GET =
  typeof AbortController === 'function'
    ? Object.getOwnPropertyDescriptor(AbortController.prototype, 'signal')?.get
    : undefined;
const ABORT_SIGNAL_ABORTED_GET =
  typeof AbortSignal === 'function'
    ? Object.getOwnPropertyDescriptor(AbortSignal.prototype, 'aborted')?.get
    : undefined;
const EVENT_TYPE_GET =
  typeof Event === 'function'
    ? Object.getOwnPropertyDescriptor(Event.prototype, 'type')?.get
    : undefined;
const READABLE_STREAM_LOCKED_GET =
  typeof ReadableStream === 'function'
    ? Object.getOwnPropertyDescriptor(ReadableStream.prototype, 'locked')?.get
    : undefined;
const WRITABLE_STREAM_LOCKED_GET =
  typeof WritableStream === 'function'
    ? Object.getOwnPropertyDescriptor(WritableStream.prototype, 'locked')?.get
    : undefined;
const TRANSFORM_STREAM_READABLE_GET =
  typeof TransformStream === 'function'
    ? Object.getOwnPropertyDescriptor(TransformStream.prototype, 'readable')
        ?.get
    : undefined;
const BLOB_SIZE_GET =
  typeof Blob === 'function'
    ? Object.getOwnPropertyDescriptor(Blob.prototype, 'size')?.get
    : undefined;
const TEXT_ENCODER_ENCODING_GET =
  typeof TextEncoder === 'function'
    ? Object.getOwnPropertyDescriptor(TextEncoder.prototype, 'encoding')?.get
    : undefined;
const TEXT_DECODER_ENCODING_GET =
  typeof TextDecoder === 'function'
    ? Object.getOwnPropertyDescriptor(TextDecoder.prototype, 'encoding')?.get
    : undefined;

const ARRAY_ITER_NEXT = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF([][Symbol.iterator]())?.next;
  } catch {
    return undefined;
  }
})();
const STRING_ITER_NEXT = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF(''[Symbol.iterator]())?.next;
  } catch {
    return undefined;
  }
})();
const REGEXP_ITER_NEXT = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF('a'.matchAll(/a/g))?.next;
  } catch {
    return undefined;
  }
})();
const GENERATOR_RETURN = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF((function* () {})())?.return;
  } catch {
    return undefined;
  }
})();

const INTL_BRAND_PROBES = (() => {
  const probes = [];
  if (typeof Intl !== 'object' || Intl === null) return Object.freeze(probes);
  const resolvedNames = [
    'DateTimeFormat',
    'NumberFormat',
    'Collator',
    'PluralRules',
    'RelativeTimeFormat',
    'ListFormat',
    'Segmenter',
    'DisplayNames',
  ];
  for (const name of resolvedNames) {
    const ctor = Intl[name];
    const fn = ctor?.prototype?.resolvedOptions;
    if (typeof fn === 'function') probes.push(fn);
  }
  if (typeof Intl.Locale === 'function') {
    const baseNameGet = Object.getOwnPropertyDescriptor(
      Intl.Locale.prototype,
      'baseName'
    )?.get;
    if (typeof baseNameGet === 'function') probes.push(baseNameGet);
  }
  return Object.freeze(probes);
})();

const PRIVATE_BRAND_SYMBOLS = (() => {
  const syms = new Set();
  const sampleMakers = [
    () => (typeof EventTarget === 'function' ? new EventTarget() : null),
    () => (typeof Event === 'function' ? new Event('x') : null),
    () => (typeof FormData === 'function' ? new FormData() : null),
    () =>
      typeof Request === 'function'
        ? new Request('https://example.invalid')
        : null,
    () => (typeof Response === 'function' ? new Response() : null),
  ];
  for (const make of sampleMakers) {
    try {
      const sample = make();
      if (!sample || typeof sample !== 'object') continue;
      for (const sym of Object.getOwnPropertySymbols(sample)) {
        if (Symbol.keyFor(sym) === undefined) syms.add(sym);
      }
    } catch {}
  }
  return Object.freeze([...syms]);
})();

const HEADERS_BRAND_GETTERS = (() => {
  const getters = [];
  if (typeof Headers !== 'function') return Object.freeze(getters);
  try {
    const stripped = Object.setPrototypeOf(new Headers(), null);
    const plain = {};
    const nullObj = Object.create(null);
    for (const sym of Object.getOwnPropertySymbols(Headers.prototype)) {
      const desc = Object.getOwnPropertyDescriptor(Headers.prototype, sym);
      if (typeof desc?.get !== 'function') continue;
      let okStripped = false;
      try {
        desc.get.call(stripped);
        okStripped = true;
      } catch {}
      if (!okStripped) continue;
      let throwsPlain = false;
      try {
        desc.get.call(plain);
      } catch {
        throwsPlain = true;
      }
      let throwsNull = false;
      try {
        desc.get.call(nullObj);
      } catch {
        throwsNull = true;
      }
      if (throwsPlain && throwsNull) getters.push(desc.get);
    }
  } catch {}
  return Object.freeze(getters);
})();

const UTIL_TYPE_CHECKS = Object.freeze(
  [
    'isNativeError',
    'isDate',
    'isRegExp',
    'isMap',
    'isSet',
    'isWeakMap',
    'isWeakSet',
    'isPromise',
    'isAnyArrayBuffer',
    'isArrayBufferView',
    'isArgumentsObject',
    'isBoxedPrimitive',
    'isGeneratorObject',
    'isMapIterator',
    'isSetIterator',
    'isModuleNamespaceObject',
    'isExternal',
    'isCryptoKey',
    'isKeyObject',
  ]
    .map((name) => NODE_UTIL_TYPES?.[name])
    .filter((fn) => typeof fn === 'function')
);

const UNCONDITIONAL_CALL_PROBES = Object.freeze(
  [
    WEAK_REF_DEREF,
    URL_HREF_GET,
    URL_SEARCH_PARAMS_TO_STRING,
    DOM_EXCEPTION_NAME_GET,
    ABORT_CONTROLLER_SIGNAL_GET,
    ABORT_SIGNAL_ABORTED_GET,
    EVENT_TYPE_GET,
    READABLE_STREAM_LOCKED_GET,
    WRITABLE_STREAM_LOCKED_GET,
    TRANSFORM_STREAM_READABLE_GET,
    BLOB_SIZE_GET,
    TEXT_ENCODER_ENCODING_GET,
    TEXT_DECODER_ENCODING_GET,
    ARRAY_ITER_NEXT,
    STRING_ITER_NEXT,
    REGEXP_ITER_NEXT,
    GENERATOR_RETURN,
    ...INTL_BRAND_PROBES,
    ...HEADERS_BRAND_GETTERS,
  ].filter((fn) => typeof fn === 'function')
);

function withSuppressedStackTrace(fn) {
  const desc = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
  const canAdjust =
    desc !== undefined &&
    HAS_OWN.call(desc, 'value') &&
    HAS_OWN.call(desc, 'writable') &&
    desc.writable === true;
  const previous = canAdjust ? desc.value : undefined;
  if (canAdjust) {
    Error.stackTraceLimit = 0;
  }
  try {
    return fn();
  } finally {
    if (canAdjust) {
      Error.stackTraceLimit = previous;
    }
  }
}

function hasExoticBrand(value) {
  for (let i = 0; i < UTIL_TYPE_CHECKS.length; i += 1) {
    try {
      if (UTIL_TYPE_CHECKS[i](value)) return true;
    } catch {
      return true;
    }
  }
  for (let i = 0; i < PRIVATE_BRAND_SYMBOLS.length; i += 1) {
    try {
      if (HAS_OWN.call(value, PRIVATE_BRAND_SYMBOLS[i])) return true;
    } catch {
      return true;
    }
  }
  return withSuppressedStackTrace(() => {
    for (let i = 0; i < UNCONDITIONAL_CALL_PROBES.length; i += 1) {
      try {
        UNCONDITIONAL_CALL_PROBES[i].call(value);
        return true;
      } catch {}
    }
    if (FINAL_REG_UNREGISTER !== undefined) {
      try {
        FINAL_REG_UNREGISTER.call(value, REGISTRY_TOKEN);
        return true;
      } catch {}
    }
    return false;
  });
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (HAS_OWN.call(value, Symbol.toStringTag)) return false;
    if (OBJ_TO_STRING.call(value) !== '[object Object]') return false;
  } catch {
    return false;
  }
  let canCache = false;
  try {
    canCache =
      typeof NODE_UTIL_TYPES?.isProxy === 'function' &&
      !NODE_UTIL_TYPES.isProxy(value);
  } catch {
    return false;
  }
  if (canCache && NON_EXOTIC_CACHE.has(value)) return true;
  if (hasExoticBrand(value)) return false;
  if (canCache) NON_EXOTIC_CACHE.add(value);
  return true;
}

function isPlainRecord(value) {
  return isPlainObject(value);
}

function compareCodeUnit(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function defineOwnField(target, key, value) {
  const desc = Object.create(null);
  desc.value = value;
  desc.writable = true;
  desc.enumerable = true;
  desc.configurable = true;
  Object.defineProperty(target, key, desc);
}

function readOwnField(record, key) {
  if (!HAS_OWN.call(record, key)) return undefined;
  return record[key];
}

function snapshotDenseArray(value, label) {
  let isArr;
  try {
    isArr = ARRAY_IS_ARRAY(value);
  } catch {
    throw new TypeError(`${label} must be an array.`);
  }
  if (!isArr) {
    throw new TypeError(`${label} must be an array.`);
  }
  let len;
  try {
    len = value.length;
  } catch {
    throw new TypeError(`${label} length is unreadable.`);
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  ) {
    throw new TypeError(`${label} has an invalid length.`);
  }
  const out = [];
  for (let i = 0; i < len; i += 1) {
    let hasIndex;
    try {
      hasIndex = HAS_OWN.call(value, i);
    } catch {
      throw new TypeError(`${label} could not be inspected at index ${i}.`);
    }
    if (!hasIndex) {
      throw new TypeError(`${label} must not be sparse at index ${i}.`);
    }
    out.push(value[i]);
  }
  let endLen;
  try {
    endLen = value.length;
  } catch {
    throw new TypeError(`${label} mutated during inspection.`);
  }
  if (!Object.is(endLen, len)) {
    throw new TypeError(`${label} mutated during inspection.`);
  }
  return out;
}

function sentenceSplit(text) {
  return String(text ?? '')
    .split(/\n+|(?<=[.?!])\s+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

function termsOf(text, tokenize) {
  const rawTokens = snapshotDenseArray(tokenize(text), 'tokenize result');
  const terms = [];
  for (let i = 0; i < rawTokens.length; i += 1) {
    const token = rawTokens[i];
    if (!isPlainRecord(token)) {
      throw new TypeError(`tokenize returned invalid token at index ${i}.`);
    }
    const term = readOwnField(token, 'term');
    if (typeof term === 'string' && term.length > 0) {
      terms.push(term);
    }
  }
  return terms;
}

function negateToken(token) {
  const hyphen = token.indexOf('-');
  if (hyphen > 0) {
    const prefix = token.slice(0, hyphen);
    const stem = token.slice(hyphen + 1);
    const rule = NEGATION_PREFIXES.find((item) => item.prefix === prefix);
    if (rule && INDEX.tokenToConcept.has(stem))
      return { stem, concept: INDEX.tokenToConcept.get(stem) };
    return null;
  }
  for (const rule of NEGATION_PREFIXES) {
    if (rule.hyphenOnly) continue;
    if (!token.startsWith(rule.prefix)) continue;
    const stem = token.slice(rule.prefix.length);
    if (stem.length < 5) continue;
    if (!INDEX.tokenToConcept.has(stem)) continue;
    return { stem, concept: INDEX.tokenToConcept.get(stem) };
  }
  return null;
}

function matchConcept(tokens) {
  let found = null;
  const consumed = new Set();
  for (const phrase of INDEX.phrases) {
    for (
      let index = 0;
      index <= tokens.length - phrase.tokens.length;
      index += 1
    ) {
      let ok = true;
      for (let offset = 0; offset < phrase.tokens.length; offset += 1) {
        if (tokens[index + offset] !== phrase.tokens[offset]) ok = false;
      }
      if (!ok) continue;
      found = prefer(found, {
        concept: phrase.concept,
        negated: false,
        at: index,
      });
      for (let offset = 0; offset < phrase.tokens.length; offset += 1)
        consumed.add(index + offset);
    }
  }
  tokens.forEach((token, index) => {
    if (consumed.has(index)) return;
    const negated = negateToken(token);
    if (negated) {
      found = prefer(found, {
        concept: negated.concept,
        negated: true,
        at: index,
      });
      return;
    }
    const concept = INDEX.tokenToConcept.get(token);
    if (concept) found = prefer(found, { concept, negated: false, at: index });
  });
  return found;
}

function prefer(current, next) {
  if (!current) return next;
  const rank = (concept) => Object.keys(CONCEPTS).indexOf(concept);
  const left = rank(current.concept);
  const right = rank(next.concept);
  if (right !== left) return right < left ? next : current;
  if (next.negated && !current.negated) return next;
  return current;
}

function scanCues(tokens) {
  const found = [];
  const consumed = new Set();
  for (let index = 0; index < tokens.length; index += 1) {
    if (consumed.has(index)) continue;
    let matched = null;
    for (const cue of CUE_PHRASES) {
      if (index + cue.tokens.length > tokens.length) continue;
      let ok = true;
      for (let offset = 0; offset < cue.tokens.length; offset += 1) {
        if (tokens[index + offset] !== cue.tokens[offset]) ok = false;
      }
      if (!ok) continue;
      matched = cue;
      break;
    }
    if (!matched) continue;
    found.push(matched);
    for (let offset = 0; offset < matched.tokens.length; offset += 1)
      consumed.add(index + offset);
    index += matched.tokens.length - 1;
  }
  return found;
}

function cueFlags(cues) {
  const flags = {
    modality: null,
    exception: false,
    before: false,
    after: false,
    supersedes: false,
    overrides: false,
    contradicts: false,
    applies: false,
  };
  for (const cue of cues) {
    if (cue.kind === 'modality' && flags.modality !== 'prohibit')
      flags.modality = cue.value;
    if (cue.kind === 'exception') flags.exception = true;
    if (cue.kind === 'temporal' && cue.value === 'before') flags.before = true;
    if (cue.kind === 'temporal' && cue.value === 'after') flags.after = true;
    if (cue.kind === 'scope' && cue.value === 'only-for')
      flags.exception = true;
    if (cue.kind === 'scope' && cue.value === 'applies-to')
      flags.applies = true;
    if (cue.kind === 'link' && cue.value === 'supersedes')
      flags.supersedes = true;
    if (cue.kind === 'link' && cue.value === 'overrides')
      flags.overrides = true;
    if (cue.kind === 'link' && cue.value === 'contradicts')
      flags.contradicts = true;
  }
  return flags;
}

function relationsFor(flags, negated) {
  const relations = [];
  if (flags.modality === 'prohibit' || negated) relations.push('prohibits');
  else if (flags.modality === 'require') relations.push('requires');
  else if (flags.modality === 'permit') relations.push('permits');
  else relations.push('equivalent');
  if (flags.exception) {
    relations.push('qualifies');
    relations.push('excepts');
  }
  if (flags.before) relations.push('valid_before');
  if (flags.after) relations.push('valid_after');
  if (flags.supersedes) relations.push('supersedes');
  if (flags.overrides) relations.push('overrides');
  if (flags.applies) relations.push('applies_to');
  if (flags.contradicts) relations.push('contradicts');
  return [...new Set(relations)].filter((relation) =>
    RELATION_SET.has(relation)
  );
}

function phraseAliases(concept) {
  const entry = CONCEPTS[concept];
  if (!entry) return [];
  return [...entry.aliases, ...entry.phrases].sort(compareCodeUnit);
}

function clip(text, count) {
  const words = String(text ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, count);
  return words.join(' ');
}

function emptyArtifact(kind, compiler) {
  return { version: 1, kind, compiler, claims: [], edges: [], aliases: {} };
}

/**
 * Compile public documents into a query-independent semantic image.
 * Each document may carry id, heading, text, and ordinary source metadata.
 */
export function compileDocuments(documents, tokenize) {
  if (typeof tokenize !== 'function') {
    throw new TypeError('compileDocuments requires a tokenize function.');
  }
  const docList =
    documents === undefined || documents === null
      ? []
      : snapshotDenseArray(documents, 'compileDocuments documents');
  const claims = [];
  const edges = [];
  const aliases = Object.create(null);
  for (let d = 0; d < docList.length; d += 1) {
    const document = docList[d];
    if (!isPlainRecord(document)) continue;
    const docId = readOwnField(document, 'id');
    const docHeading = readOwnField(document, 'heading');
    const docText = readOwnField(document, 'text');
    const rawSource = readOwnField(document, 'source');
    const metadata = isPlainRecord(rawSource) ? rawSource : null;
    const validFrom = metadata
      ? readOwnField(metadata, 'validFrom')
      : undefined;
    const validTo = metadata ? readOwnField(metadata, 'validTo') : undefined;
    const sentences = sentenceSplit(docText);
    sentences.forEach((sentence, sentenceIndex) => {
      const tokens = termsOf(`${docHeading ?? ''}. ${sentence}`, tokenize);
      const concept = matchConcept(tokens);
      const flags = cueFlags(scanCues(tokens));
      if (
        !concept &&
        !flags.modality &&
        !flags.exception &&
        !flags.before &&
        !flags.after &&
        !flags.supersedes &&
        !flags.overrides &&
        !flags.contradicts &&
        !flags.applies
      ) {
        return;
      }
      const negated =
        Boolean(concept?.negated) || flags.modality === 'prohibit';
      const conceptName = concept?.concept ?? 'local';
      const relations = relationsFor(flags, negated);
      const claimAliases = concept ? phraseAliases(concept.concept) : [];
      const id = `c:${docId}:${sentenceIndex}:${conceptName}:${negated ? 'neg' : 'pos'}`;
      const subject = clip(docHeading || sentence, 8);
      const predicate =
        conceptName === 'local' ? (flags.modality ?? 'state') : conceptName;
      const claim = {
        id,
        subject,
        predicate,
        object: clip(sentence, 16),
        concept: conceptName,
        polarity: negated ? 'negative' : 'positive',
        modality: flags.modality ?? (negated ? 'prohibit' : 'define'),
        aliases: claimAliases,
        evidenceIds: [docId],
      };
      claims.push(claim);
      const target = concept ? `concept:${concept.concept}` : `local:${id}`;
      if (concept) aliases[concept.concept] = phraseAliases(concept.concept);
      for (const relation of relations) {
        edges.push({
          from: id,
          relation,
          to: target,
          evidenceIds: [docId],
        });
      }
      if (validFrom) {
        edges.push({
          from: id,
          relation: 'valid_after',
          to: target,
          evidenceIds: [docId],
        });
      }
      if (validTo) {
        edges.push({
          from: id,
          relation: 'valid_before',
          to: target,
          evidenceIds: [docId],
        });
      }
    });
  }
  claims.sort((a, b) => compareCodeUnit(a.id, b.id));
  const seenEdges = new Set();
  const uniqueEdges = [];
  for (const edge of edges) {
    const key = `${edge.from}|${edge.relation}|${edge.to}|${edge.evidenceIds.join(',')}`;
    if (seenEdges.has(key)) continue;
    seenEdges.add(key);
    uniqueEdges.push(edge);
  }
  uniqueEdges.sort((a, b) =>
    compareCodeUnit(
      `${a.from}|${a.relation}|${a.to}`,
      `${b.from}|${b.relation}|${b.to}`
    )
  );
  const aliasMap = {};
  for (const key of Object.keys(aliases).sort(compareCodeUnit)) {
    defineOwnField(aliasMap, key, aliases[key]);
  }
  return {
    version: 1,
    kind: 's1',
    compiler: COMPILER_VERSION,
    claims,
    edges: uniqueEdges,
    aliases: aliasMap,
  };
}

/**
 * S0: project the current production claim graph into the experimental image.
 * Aliases are the endpoint tokens only. No synonym lexicon is applied.
 */
export function projectProductionGraph(graph, docIds) {
  if (graph !== undefined && graph !== null && !isPlainRecord(graph)) {
    throw new TypeError('projectProductionGraph graph must be a plain object.');
  }
  let safeDocIds = null;
  if (docIds !== undefined && docIds !== null) {
    if (typeof docIds !== 'object') {
      throw new TypeError(
        'projectProductionGraph docIds must be an object or array.'
      );
    }
    let isArrDocIds = false;
    try {
      isArrDocIds = ARRAY_IS_ARRAY(docIds);
      OBJ_GET_PROTOTYPE_OF(docIds);
    } catch {
      throw new TypeError(
        'projectProductionGraph docIds must be an object or array.'
      );
    }
    if (isArrDocIds) {
      safeDocIds = snapshotDenseArray(docIds, 'projectProductionGraph docIds');
    } else if (!hasExoticBrand(docIds)) {
      safeDocIds = docIds;
    } else {
      throw new TypeError(
        'projectProductionGraph docIds must be an object or array.'
      );
    }
  }
  const rawNodesProp = graph ? readOwnField(graph, 'nodes') : undefined;
  const rawNodes =
    rawNodesProp === undefined || rawNodesProp === null
      ? []
      : snapshotDenseArray(rawNodesProp, 'projectProductionGraph graph.nodes');
  const labels = new Map();
  for (let i = 0; i < rawNodes.length; i += 1) {
    const node = rawNodes[i];
    if (!isPlainRecord(node)) continue;
    const nodeId = readOwnField(node, 'id');
    const nodeLabel = readOwnField(node, 'label');
    labels.set(nodeId, typeof nodeLabel === 'string' ? nodeLabel : '');
  }
  const claims = [];
  const edges = [];
  const rawEdgesProp = graph ? readOwnField(graph, 'edges') : undefined;
  const rawEdges =
    rawEdgesProp === undefined || rawEdgesProp === null
      ? []
      : snapshotDenseArray(rawEdgesProp, 'projectProductionGraph graph.edges');
  for (let i = 0; i < rawEdges.length; i += 1) {
    const edge = rawEdges[i];
    if (!isPlainRecord(edge)) continue;
    const rawEvidenceProp = readOwnField(edge, 'evidence');
    const rawEvidence =
      rawEvidenceProp === undefined || rawEvidenceProp === null
        ? []
        : snapshotDenseArray(
            rawEvidenceProp,
            `projectProductionGraph graph.edges[${i}].evidence`
          );
    const evidenceIds = [];
    for (let j = 0; j < rawEvidence.length; j += 1) {
      const blockId = rawEvidence[j];
      if (safeDocIds === null) continue;
      let resolved;
      try {
        resolved = HAS_OWN.call(safeDocIds, blockId)
          ? safeDocIds[blockId]
          : undefined;
      } catch {
        continue;
      }
      if (typeof resolved === 'string') evidenceIds.push(resolved);
    }
    if (evidenceIds.length === 0) continue;
    const edgeFrom = readOwnField(edge, 'from');
    const edgeTo = readOwnField(edge, 'to');
    const edgeId = readOwnField(edge, 'id');
    const edgePredicate = readOwnField(edge, 'p');
    const subject = labels.get(edgeFrom) ?? '';
    const object = labels.get(edgeTo) ?? '';
    const id = `s0:${edgeId}`;
    const sortedEvidence = [...new Set(evidenceIds)].sort(compareCodeUnit);
    claims.push({
      id,
      subject,
      predicate: edgePredicate || 'is',
      object,
      concept: 'production',
      polarity: 'positive',
      modality: 'define',
      aliases: [],
      evidenceIds: sortedEvidence,
    });
    edges.push({
      from: id,
      relation: 'equivalent',
      to: `node:${edgeTo}`,
      evidenceIds: [...sortedEvidence],
    });
  }
  claims.sort((a, b) => compareCodeUnit(a.id, b.id));
  edges.sort((a, b) => compareCodeUnit(a.from, b.from));
  return { ...emptyArtifact('s0', 'production-claim-graph'), claims, edges };
}

export function relationCounts(artifact) {
  if (artifact !== undefined && artifact !== null && !isPlainRecord(artifact)) {
    throw new TypeError('relationCounts artifact must be a plain object.');
  }
  const counts = Object.create(null);
  const rawEdges = artifact ? readOwnField(artifact, 'edges') : undefined;
  const edges =
    rawEdges === undefined || rawEdges === null
      ? []
      : snapshotDenseArray(rawEdges, 'relationCounts artifact.edges');
  for (let i = 0; i < edges.length; i += 1) {
    const edge = edges[i];
    if (!isPlainRecord(edge)) continue;
    const relation = readOwnField(edge, 'relation');
    if (typeof relation !== 'string') continue;
    counts[relation] = (counts[relation] ?? 0) + 1;
  }
  const result = {};
  for (const key of Object.keys(counts)) {
    defineOwnField(result, key, counts[key]);
  }
  return result;
}
