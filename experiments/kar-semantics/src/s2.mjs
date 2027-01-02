/**
 * S2 model-assisted semantic compiler.
 *
 * The model runs only while the artifact is built. It receives source
 * sentences. It does not receive a query or benchmark labels. Query-time
 * code must read the frozen artifact and must not call this module.
 */

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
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

function readOwn(record, key) {
  if (record === null || record === undefined) return undefined;
  try {
    return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
  } catch {
    return undefined;
  }
}

function ownProp(record, key) {
  if (!isPlainRecord(record)) return undefined;
  return readOwn(record, key);
}

function isNonNegSafeInt(value) {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    !Object.is(value, -0)
  );
}

function readDenseArrayStrict(value, label) {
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
  if (!isNonNegSafeInt(len)) {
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

function readDenseArraySoft(value) {
  try {
    return readDenseArrayStrict(value, 'array');
  } catch {
    return [];
  }
}

function safeText(value) {
  if (typeof value === 'string') return value;
  if (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    !Object.is(value, -0)
  ) {
    return String(value);
  }
  if (typeof value === 'boolean') return String(value);
  return '';
}

function compareCodeUnit(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function safeTokenizeTerms(text, tokenize) {
  const raw = readDenseArrayStrict(tokenize(text), 'tokenize result');
  const out = [];
  for (let i = 0; i < raw.length; i += 1) {
    const token = raw[i];
    if (!isPlainRecord(token)) continue;
    const term = readOwn(token, 'term');
    if (typeof term === 'string') out.push(term);
  }
  return out;
}

import { SEED_STOP, RELATIONS } from './lexicon.mjs';
import { sha256Text } from './canonicalize.mjs';

export const S2_VERSION = 'kar-semantics-s2-1';
export const S2_MODEL = 'llama3.1:latest';
export const S2_PROVIDER = 'ollama';
export const S2_TEMPERATURE = 0;

export const S2_PROMPT = `You extract structured claims from source passages. No user question is provided. Do not guess who will search these passages. Return JSON only, with this shape:
{"claims":[{"index":0,"subject":"","predicate":"","object":"","modality":"define","polarity":"positive","aliases":[],"conditions":[],"validity":{"before":"","after":""},"relations":[{"relation":"equivalent","target":""}]}]}
Allowed modality values are permit, prohibit, require, and define.
Allowed polarity values are positive and negative.
Allowed relation values are supports, contradicts, qualifies, excepts, overrides, supersedes, applies_to, valid_before, valid_after, requires, permits, prohibits, and equivalent.
Aliases are at most six ordinary synonyms of the predicate. Do not copy the subject. Do not copy the whole sentence.
A prohibition has negative polarity and a prohibits relation. A permission has a permits relation. A requirement has a requires relation. An exception or an only-if condition adds qualifies or excepts. A time bound adds valid_before or valid_after. A replacement adds supersedes or overrides.
If a passage states no claim, return {"claims":[]}. Use the given passage index. Do not invent passages.
Shape example, not a source passage: a passage saying a driver may not depart unless a ramp is clear would use predicate depart, modality prohibit, polarity negative, relations prohibits and excepts, and aliases such as leave and depart.`;

export const PROMPT_DIGEST = sha256Text(S2_PROMPT);

const RELATION_SET = new Set(RELATIONS);
const GATE =
  /\b(is|are|was|were|remains|remain|stays|stay|keeps|keep|retains|retain|becomes|become|may|must|shall|cannot|can|applies|apply|unless|except|before|after|until|effective|supersedes|replaces|overrides|prohibited|forbidden|required|permitted)\b|(?:^|[\s-])(?:non|un|ir|im|il)[a-z]{5,}/i;

export function sentenceGated(text) {
  return GATE.test(safeText(text));
}

function sentencesOf(text) {
  return safeText(text)
    .split(/\n+|(?<=[.?!])\s+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

function clip(value, max) {
  return safeText(value).replace(/\s+/g, ' ').trim().slice(0, max);
}

function aliasList(value, tokenize) {
  const source = readDenseArraySoft(value);
  const out = [];
  const seen = new Set();
  for (const item of source) {
    if (typeof item !== 'string' || item.length === 0) continue;
    const tokens = safeTokenizeTerms(item, tokenize).filter(
      (token) => token.length >= 3 && !SEED_STOP.has(token)
    );
    if (tokens.length === 0 || tokens.length > 3) continue;
    const alias = tokens.join(' ');
    if (seen.has(alias)) continue;
    seen.add(alias);
    out.push(alias);
    if (out.length >= 6) break;
  }
  return out;
}

function mapClaim(raw, tokenize) {
  const relations = [];
  const rawRelations = readDenseArraySoft(readOwn(raw, 'relations'));
  for (const item of rawRelations) {
    const relation = ownProp(item, 'relation');
    if (typeof relation === 'string' && RELATION_SET.has(relation)) {
      relations.push(relation);
    }
  }
  const rawModality = readOwn(raw, 'modality');
  const modality = ['permit', 'prohibit', 'require', 'define'].includes(
    rawModality
  )
    ? rawModality
    : 'define';
  const rawPolarity = readOwn(raw, 'polarity');
  const polarity =
    rawPolarity === 'negative' || modality === 'prohibit'
      ? 'negative'
      : 'positive';
  if (modality === 'prohibit' && !relations.includes('prohibits')) {
    relations.push('prohibits');
  }
  if (modality === 'permit' && !relations.includes('permits')) {
    relations.push('permits');
  }
  if (modality === 'require' && !relations.includes('requires')) {
    relations.push('requires');
  }
  const rawConditions = readDenseArraySoft(readOwn(raw, 'conditions'));
  if (rawConditions.length > 0 && !relations.includes('qualifies')) {
    relations.push('qualifies');
  }
  const rawValidity = readOwn(raw, 'validity');
  const validity = isPlainRecord(rawValidity) ? rawValidity : null;
  if (
    validity &&
    readOwn(validity, 'before') &&
    !relations.includes('valid_before')
  ) {
    relations.push('valid_before');
  }
  if (
    validity &&
    readOwn(validity, 'after') &&
    !relations.includes('valid_after')
  ) {
    relations.push('valid_after');
  }
  if (relations.length === 0) relations.push('equivalent');
  const rawPred = readOwn(raw, 'predicate');
  const predicate =
    clip(typeof rawPred === 'string' ? rawPred : '', 80) || 'state';
  const rawAliases = readDenseArraySoft(readOwn(raw, 'aliases'));
  const aliases = aliasList([predicate, ...rawAliases], tokenize);
  const rawSubj = readOwn(raw, 'subject');
  const rawObj = readOwn(raw, 'object');
  return {
    subject: clip(typeof rawSubj === 'string' ? rawSubj : '', 80),
    predicate,
    object: clip(typeof rawObj === 'string' ? rawObj : '', 120),
    modality,
    polarity,
    aliases,
    relations: [...new Set(relations)],
  };
}

function parseClaims(text) {
  if (typeof text !== 'string') return [];
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return [];
  let body;
  try {
    body = JSON.parse(text.slice(start, end + 1));
  } catch {
    return [];
  }
  if (!isPlainRecord(body)) return [];
  const list = readDenseArraySoft(readOwn(body, 'claims'));
  return list.filter((item) => {
    if (!isPlainRecord(item)) return false;
    const idx = readOwn(item, 'index');
    return isNonNegSafeInt(idx);
  });
}

async function ollamaChat(model, user) {
  let lastError = null;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      const response = await fetch('http://127.0.0.1:11434/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          model,
          stream: false,
          format: 'json',
          keep_alive: '30m',
          options: {
            temperature: S2_TEMPERATURE,
            num_predict: 512,
            num_ctx: 2048,
          },
          messages: [
            { role: 'system', content: S2_PROMPT },
            { role: 'user', content: user },
          ],
        }),
      });
      if (!response.ok)
        throw new Error(
          `Local model request failed with status ${response.status}`
        );
      const body = await response.json();
      return body.message?.content ?? '';
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 2000 * (attempt + 1)));
    }
  }
  throw lastError;
}

function loadCache(file) {
  const map = new Map();
  if (typeof file !== 'string' || file.length === 0 || !existsSync(file)) {
    return map;
  }
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const row = JSON.parse(trimmed);
      if (!isPlainRecord(row)) continue;
      const key = readOwn(row, 'key');
      const value = readOwn(row, 'value');
      if (typeof key === 'string' && safeIsArray(value)) {
        map.set(key, readDenseArraySoft(value));
      }
    } catch {
      // Skip malformed cache lines
    }
  }
  return map;
}

function remember(file, map, key, value) {
  map.set(key, value);
  if (!file) return;
  writeFileSync(
    file,
    `${[...map.entries()].map(([itemKey, itemValue]) => JSON.stringify({ key: itemKey, value: itemValue })).join('\n')}\n`
  );
}

/**
 * Compile documents with the local model. `cacheFile` freezes model outputs.
 * A second call with the same cache does not contact the model.
 */
export async function compileWithModel(documents, tokenize, options = {}) {
  if (typeof tokenize !== 'function') {
    throw new TypeError('compileWithModel requires a tokenize function.');
  }
  if (!isPlainRecord(options)) {
    throw new TypeError('compileWithModel options must be a plain object.');
  }
  const rawModel = readOwn(options, 'model');
  if (
    rawModel !== undefined &&
    (typeof rawModel !== 'string' || rawModel.trim().length === 0)
  ) {
    throw new TypeError(
      'compileWithModel options.model must be a non-empty string.'
    );
  }
  const model = rawModel ?? S2_MODEL;
  const rawCacheFile = readOwn(options, 'cacheFile');
  if (
    rawCacheFile !== undefined &&
    rawCacheFile !== null &&
    typeof rawCacheFile !== 'string'
  ) {
    throw new TypeError('compileWithModel options.cacheFile must be a string.');
  }
  const cacheFile = rawCacheFile ?? undefined;
  const cache = loadCache(cacheFile);
  const safeDocs = readDenseArrayStrict(documents, 'documents');
  const groups = new Map();
  for (const document of safeDocs) {
    if (!isPlainRecord(document)) continue;
    const docId = readOwn(document, 'id');
    if (typeof docId !== 'string') continue;
    const docText = readOwn(document, 'text');
    const docHeading = safeText(readOwn(document, 'heading'));
    const rawSource = readOwn(document, 'source');
    const docSource = isPlainRecord(rawSource) ? rawSource : null;
    const hasValidFrom = Boolean(docSource && readOwn(docSource, 'validFrom'));
    const hasValidTo = Boolean(docSource && readOwn(docSource, 'validTo'));
    sentencesOf(docText).forEach((sentence, sentenceIndex) => {
      const passage = `${docHeading}. ${sentence}`.trim();
      if (!sentenceGated(passage)) return;
      const key = sha256Text(passage);
      if (!groups.has(key)) groups.set(key, { passage, docs: [] });
      groups
        .get(key)
        .docs.push({ id: docId, sentenceIndex, hasValidFrom, hasValidTo });
    });
  }
  const uniques = [...groups.entries()].sort((a, b) =>
    compareCodeUnit(a[0], b[0])
  );
  const extracted = new Map();
  let calls = 0;
  let cacheHits = 0;
  let failures = 0;
  const batchSize = 4;
  for (let offset = 0; offset < uniques.length; offset += batchSize) {
    const batch = uniques.slice(offset, offset + batchSize);
    const payload = batch.map(([, group], index) => ({
      index,
      passage: group.passage,
    }));
    const cacheKey = sha256Text(
      `${PROMPT_DIGEST}\n${model}\n${JSON.stringify(payload)}`
    );
    let parsed = cache.get(cacheKey);
    if (parsed) {
      cacheHits += 1;
    } else {
      calls += 1;
      const raw = await ollamaChat(
        model,
        JSON.stringify({ passages: payload })
      );
      parsed = parseClaims(raw);
      if (raw.trim() && parsed.length === 0 && !raw.includes('"claims"'))
        failures += 1;
      remember(cacheFile, cache, cacheKey, parsed);
    }
    for (const rawClaim of readDenseArraySoft(parsed)) {
      if (!isPlainRecord(rawClaim)) continue;
      const claimIndex = readOwn(rawClaim, 'index');
      if (!isNonNegSafeInt(claimIndex) || claimIndex >= batch.length) continue;
      const key = batch[claimIndex][0];
      if (!extracted.has(key)) extracted.set(key, []);
      extracted.get(key).push(mapClaim(rawClaim, tokenize));
    }
  }
  const claims = [];
  const edges = [];
  const aliases = Object.create(null);
  for (const [key, group] of uniques) {
    const mapped = extracted.get(key) ?? [];
    for (const doc of group.docs) {
      mapped.forEach((item, itemIndex) => {
        const conceptToken =
          safeTokenizeTerms(item.predicate, tokenize).find(
            (token) => token.length >= 3
          ) ?? 'state';
        const id = `m:${doc.id}:${doc.sentenceIndex}:${itemIndex}:${conceptToken}`;
        claims.push({
          id,
          subject: item.subject,
          predicate: item.predicate,
          object: item.object,
          concept: conceptToken,
          polarity: item.polarity,
          modality: item.modality,
          aliases: item.aliases,
          evidenceIds: [doc.id],
        });
        const target = `concept:${conceptToken}`;
        aliases[conceptToken] = [
          ...new Set([...(aliases[conceptToken] ?? []), ...item.aliases]),
        ].sort(compareCodeUnit);
        for (const relation of item.relations) {
          edges.push({ from: id, relation, to: target, evidenceIds: [doc.id] });
        }
        if (doc.hasValidFrom) {
          edges.push({
            from: id,
            relation: 'valid_after',
            to: target,
            evidenceIds: [doc.id],
          });
        }
        if (doc.hasValidTo) {
          edges.push({
            from: id,
            relation: 'valid_before',
            to: target,
            evidenceIds: [doc.id],
          });
        }
      });
    }
  }
  claims.sort((a, b) => compareCodeUnit(a.id, b.id));
  edges.sort((a, b) =>
    compareCodeUnit(
      `${a.from}|${a.relation}|${a.to}`,
      `${b.from}|${b.relation}|${b.to}`
    )
  );
  const aliasMap = {};
  for (const key of OBJ_KEYS(aliases).sort(compareCodeUnit)) {
    OBJ_DEFINE_PROPERTY(aliasMap, key, {
      value: aliases[key],
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return {
    artifact: {
      version: 1,
      kind: 's2',
      compiler: S2_VERSION,
      claims,
      edges,
      aliases: aliasMap,
    },
    calls,
    cacheHits,
    failures,
    model,
    provider: S2_PROVIDER,
    temperature: S2_TEMPERATURE,
    promptDigest: PROMPT_DIGEST,
  };
}
