import {
  bitCount,
  coverageOfIds,
  minimumFeasibleSize,
  selectGreedy,
  selectOracle,
} from './selector.mjs';

export const BUDGETS = Object.freeze([2, 3, 4, 5, 8, 10]);
export const DEPTHS = Object.freeze([10, 20, 50, 100]);

const EPS = 1e-9;
const MAX_ARRAY_ITEMS = 1_000_000;
const MAX_UINT32 = 0xffff_ffff;
const ownProp = Object.prototype.hasOwnProperty;
const objectToString = Object.prototype.toString;
const mapGet = Map.prototype.get;

const REJECTED_OBJECT_TAGS = new Set([
  '[object Date]',
  '[object RegExp]',
  '[object Map]',
  '[object Set]',
  '[object WeakMap]',
  '[object WeakSet]',
  '[object ArrayBuffer]',
  '[object SharedArrayBuffer]',
  '[object DataView]',
  '[object Promise]',
  '[object String]',
  '[object Number]',
  '[object Boolean]',
  '[object Symbol]',
  '[object BigInt]',
  '[object Error]',
]);

function isObjectRecord(value) {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
    Reflect.getPrototypeOf(value);
    const tag = objectToString.call(value);
    if (REJECTED_OBJECT_TAGS.has(tag)) return false;
    return true;
  } catch {
    return false;
  }
}

function assertFunction(fn, label) {
  if (typeof fn !== 'function') {
    throw new TypeError(`${label} must be a function`);
  }
  try {
    Reflect.getPrototypeOf(fn);
  } catch {
    throw new TypeError(`${label} must be a callable function`);
  }
  return fn;
}

function safeFormatValue(value) {
  if (typeof value === 'string') return value;
  if (
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'bigint'
  ) {
    return String(value);
  }
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'symbol') {
    try {
      return Symbol.prototype.toString.call(value);
    } catch {
      return '[Symbol]';
    }
  }
  try {
    return String(value);
  } catch {
    try {
      return objectToString.call(value);
    } catch {
      return '[unprintable]';
    }
  }
}

function safeOwnRead(record, key) {
  if (!isObjectRecord(record)) {
    return { ok: false, present: false, value: undefined };
  }
  try {
    const desc = Object.getOwnPropertyDescriptor(record, key);
    if (!desc) {
      return { ok: true, present: false, value: undefined };
    }
    if (ownProp.call(desc, 'value')) {
      return { ok: true, present: true, value: desc.value };
    }
    const value =
      typeof desc.get === 'function' ? desc.get.call(record) : undefined;
    return { ok: true, present: true, value };
  } catch {
    return { ok: false, present: false, value: undefined };
  }
}

function assertArrayLength(value, label, maxLength = MAX_ARRAY_ITEMS) {
  let isArr = false;
  try {
    isArr = Array.isArray(value);
  } catch {
    throw new TypeError(`${label} must be an array`);
  }
  if (!isArr) {
    throw new TypeError(`${label} must be an array`);
  }
  let length;
  try {
    length = value.length;
  } catch {
    throw new TypeError(`Unable to read ${label}.length`);
  }
  if (!Number.isSafeInteger(length) || length < 0 || length > maxLength) {
    throw new RangeError(
      `${label}.length must be a bounded non-negative integer`
    );
  }
  return length;
}

function assertArrayCopy(value, label, maxLength = MAX_ARRAY_ITEMS) {
  const length = assertArrayLength(value, label, maxLength);
  const items = [];
  for (let index = 0; index < length; index += 1) {
    let desc;
    try {
      desc = Object.getOwnPropertyDescriptor(value, index);
    } catch {
      throw new TypeError(`Unable to read ${label}[${index}]`);
    }
    if (!desc) {
      throw new TypeError(
        `${label} must not contain sparse holes at index ${index}`
      );
    }
    let elem;
    try {
      elem = ownProp.call(desc, 'value')
        ? desc.value
        : typeof desc.get === 'function'
          ? desc.get.call(value)
          : undefined;
    } catch {
      throw new TypeError(`Unable to read ${label}[${index}]`);
    }
    items.push(elem);
  }
  let finalLength;
  try {
    finalLength = value.length;
  } catch {
    throw new TypeError(`Unable to read ${label}.length`);
  }
  if (finalLength !== length) {
    throw new TypeError(`${label}.length mutated during read`);
  }
  return items;
}

function assertNonNegativeInt(value, label) {
  if (typeof value !== 'number') {
    throw new TypeError(`${label} must be a non-negative integer`);
  }
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} must be a non-negative safe integer`);
  }
  return value;
}

function assertFiniteNumber(value, label) {
  if (typeof value !== 'number') {
    throw new TypeError(`${label} must be a finite number`);
  }
  if (!Number.isFinite(value)) {
    throw new RangeError(`${label} must be a finite number`);
  }
  return value + 0;
}

function assertNonNegativeFiniteNumber(value, label) {
  const num = assertFiniteNumber(value, label);
  if (num < 0) {
    throw new RangeError(`${label} must be a non-negative finite number`);
  }
  return num;
}

function readRequiredLists(instance) {
  if (!isObjectRecord(instance)) {
    throw new TypeError('instance must be an object');
  }
  const reqField = safeOwnRead(instance, 'required');
  if (!reqField.ok || !reqField.present || !isObjectRecord(reqField.value)) {
    throw new TypeError('instance.required must be an object');
  }
  const req = reqField.value;
  const supField = safeOwnRead(req, 'support');
  const oppField = safeOwnRead(req, 'opposition');
  const qualField = safeOwnRead(req, 'qualifiers');
  if (!supField.ok || !oppField.ok || !qualField.ok) {
    throw new TypeError('Unable to read instance.required lists');
  }
  return {
    support: assertArrayCopy(supField.value, 'instance.required.support'),
    opposition: assertArrayCopy(oppField.value, 'instance.required.opposition'),
    qualifiers: assertArrayCopy(
      qualField.value,
      'instance.required.qualifiers'
    ),
  };
}

function cloneOwnRecord(record, label) {
  if (!isObjectRecord(record)) {
    throw new TypeError(`${label} must be an object`);
  }
  let keys;
  try {
    keys = Object.keys(record);
  } catch {
    throw new TypeError(`Unable to inspect ${label}`);
  }
  const out = {};
  for (const key of keys) {
    const field = safeOwnRead(record, key);
    if (!field.ok) {
      throw new TypeError(`Unable to read ${label}.${key}`);
    }
    if (field.present) {
      Object.defineProperty(out, key, {
        value: field.value,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
  }
  return out;
}

function readMaskInt(maskObj, key, label) {
  const field = safeOwnRead(maskObj, key);
  if (!field.ok || !field.present) {
    throw new TypeError(
      `${label}.mask.${key} must be a 32-bit unsigned integer`
    );
  }
  if (typeof field.value !== 'number') {
    throw new TypeError(
      `${label}.mask.${key} must be a 32-bit unsigned integer`
    );
  }
  if (
    !Number.isInteger(field.value) ||
    field.value < 0 ||
    field.value > MAX_UINT32
  ) {
    throw new RangeError(
      `${label}.mask.${key} must be an integer between 0 and ${MAX_UINT32}`
    );
  }
  return field.value;
}

function readMapEntry(map, key, label) {
  try {
    return mapGet.call(map, key);
  } catch {
    throw new TypeError(`${label} must be a Map`);
  }
}

export function prepareCorpus(instance, tokenize, factMask) {
  if (!isObjectRecord(instance)) {
    throw new TypeError('instance must be an object');
  }
  assertFunction(tokenize, 'tokenize');
  assertFunction(factMask, 'factMask');
  const passagesField = safeOwnRead(instance, 'passages');
  if (!passagesField.ok || !passagesField.present) {
    throw new TypeError('instance.passages must be an array');
  }
  const passages = assertArrayCopy(passagesField.value, 'instance.passages');
  return passages.map((passage, blockId) => {
    const copy = cloneOwnRecord(passage, `instance.passages[${blockId}]`);
    if (typeof copy.text !== 'string') {
      throw new TypeError(
        `instance.passages[${blockId}].text must be a string`
      );
    }
    const authority =
      ownProp.call(copy, 'authority') &&
      copy.authority !== undefined &&
      copy.authority !== null
        ? assertFiniteNumber(
            copy.authority,
            `instance.passages[${blockId}].authority`
          )
        : 0;
    let rawTokens;
    try {
      rawTokens = tokenize(copy.text);
    } catch (err) {
      throw new TypeError('tokenize threw while processing passage text', {
        cause: err,
      });
    }
    const tokenList = assertArrayCopy(rawTokens, 'tokenize(passage.text)');
    const tokenTerms = [];
    for (let i = 0; i < tokenList.length; i += 1) {
      const token = tokenList[i];
      if (!isObjectRecord(token)) {
        throw new TypeError(
          `tokenize(passage.text)[${i}] must be an object with a string term`
        );
      }
      const termRead = safeOwnRead(token, 'term');
      if (
        !termRead.ok ||
        !termRead.present ||
        typeof termRead.value !== 'string'
      ) {
        throw new TypeError(
          `tokenize(passage.text)[${i}].term must be a string`
        );
      }
      tokenTerms.push(termRead.value);
    }
    let mask;
    try {
      mask = factMask(copy, instance);
    } catch (err) {
      throw new TypeError('factMask threw while processing passage', {
        cause: err,
      });
    }
    return {
      ...copy,
      blockId,
      authority,
      tokens: new Set(tokenTerms),
      mask,
    };
  });
}

export function alignRanking(items, ranked, docIds) {
  const itemList = assertArrayCopy(items, 'items');
  const rankedList = assertArrayCopy(ranked, 'ranked');
  const docIdList = assertArrayCopy(docIds, 'docIds');

  const byId = new Map();
  const normalizedItems = [];
  for (let index = 0; index < itemList.length; index += 1) {
    const copy = cloneOwnRecord(itemList[index], `items[${index}]`);
    if (ownProp.call(copy, 'blockId')) {
      copy.blockId = assertNonNegativeInt(
        copy.blockId,
        `items[${index}].blockId`
      );
    }
    byId.set(copy.id, copy);
    normalizedItems.push(copy);
  }

  const scored = rankedList.map((hit, index) => {
    const hitCopy = cloneOwnRecord(hit, `ranked[${index}]`);
    const blockId = assertNonNegativeInt(
      hitCopy.blockId,
      `ranked[${index}].blockId`
    );
    if (blockId >= docIdList.length) {
      throw new RangeError(
        `Ranked block ${blockId} out of bounds for docIds length ${docIdList.length}`
      );
    }
    const score = assertFiniteNumber(hitCopy.score, `ranked[${index}].score`);
    const id = docIdList[blockId];
    const item = byId.get(id);
    if (!item) {
      throw new Error(
        `Ranked block ${blockId} has doc id ${safeFormatValue(id)} with no fixture passage`
      );
    }
    return { ...item, score, blockId };
  });

  const seen = new Set(scored.map((item) => item.id));
  const rest = [];
  for (let index = 0; index < normalizedItems.length; index += 1) {
    const item = normalizedItems[index];
    if (seen.has(item.id)) continue;
    const blockId = assertNonNegativeInt(
      item.blockId,
      `items[${index}].blockId`
    );
    rest.push({ ...item, blockId, score: 0 });
  }
  rest.sort((a, b) => a.blockId - b.blockId);
  return { scored, ceiling: scored.concat(rest) };
}

function limitsFor(instance, K, override = undefined) {
  const budget = assertNonNegativeInt(K, 'K');
  let overrideObj = null;
  if (override !== undefined) {
    if (!isObjectRecord(override)) {
      throw new TypeError('override must be an object');
    }
    overrideObj = override;
  }
  const readLimit = (key) => {
    if (overrideObj !== null) {
      const ov = safeOwnRead(overrideObj, key);
      if (!ov.ok) {
        throw new TypeError(`Unable to read override.${key}`);
      }
      if (ov.present && ov.value !== undefined) {
        return assertNonNegativeFiniteNumber(ov.value, `override.${key}`);
      }
    }
    const inst = safeOwnRead(instance, key);
    if (!inst.ok) {
      throw new TypeError(`Unable to read instance.${key}`);
    }
    if (inst.present && inst.value !== undefined) {
      return assertNonNegativeFiniteNumber(inst.value, `instance.${key}`);
    }
    return 1;
  };
  return {
    K: budget,
    tau: readLimit('tau'),
    gamma: readLimit('gamma'),
    qTau: readLimit('qTau'),
  };
}

function isDual(sc, oc, qc, required, limits) {
  if (required.support.length > 0 && !(sc >= limits.tau - EPS)) return 0;
  if (required.opposition.length > 0 && !(oc >= limits.gamma - EPS)) return 0;
  if (required.qualifiers.length > 0 && !(qc >= limits.qTau - EPS)) return 0;
  return 1;
}

function zeroCoverage(required) {
  return {
    sc: required.support.length ? 0 : null,
    oc: required.opposition.length ? 0 : null,
    qc: required.qualifiers.length ? 0 : null,
  };
}

function snapshotPool(pool, label) {
  const raw = assertArrayCopy(pool, label);
  const safePool = [];
  for (let i = 0; i < raw.length; i += 1) {
    const copy = cloneOwnRecord(raw[i], `${label}[${i}]`);
    if (ownProp.call(copy, 'mask') && isObjectRecord(copy.mask)) {
      copy.mask = cloneOwnRecord(copy.mask, `${label}[${i}].mask`);
    }
    safePool.push(copy);
  }
  return safePool;
}

export function metricCell(selection, pool, instance, limits, mode) {
  if (!isObjectRecord(selection)) {
    throw new TypeError('selection must be an object');
  }
  const safePool = snapshotPool(pool, 'pool');
  const required = readRequiredLists(instance);
  const safeInstance = { required };
  if (!isObjectRecord(limits)) {
    throw new TypeError('limits must be an object');
  }
  const kRead = safeOwnRead(limits, 'K');
  const tauRead = safeOwnRead(limits, 'tau');
  const gammaRead = safeOwnRead(limits, 'gamma');
  const qTauRead = safeOwnRead(limits, 'qTau');
  if (!kRead.ok || !tauRead.ok || !gammaRead.ok || !qTauRead.ok) {
    throw new TypeError('Unable to read limits');
  }
  const safeLimits = {
    K: assertNonNegativeInt(kRead.value, 'limits.K'),
    tau: assertNonNegativeFiniteNumber(tauRead.value, 'limits.tau'),
    gamma: assertNonNegativeFiniteNumber(gammaRead.value, 'limits.gamma'),
    qTau: assertNonNegativeFiniteNumber(qTauRead.value, 'limits.qTau'),
  };

  const idsField = safeOwnRead(selection, 'ids');
  if (!idsField.ok) {
    throw new TypeError('Unable to read selection.ids');
  }
  const ids =
    !idsField.present || idsField.value === undefined || idsField.value === null
      ? []
      : assertArrayCopy(idsField.value, 'selection.ids');
  const statusField = safeOwnRead(selection, 'status');
  if (!statusField.ok) {
    throw new TypeError('Unable to read selection.status');
  }
  const status = statusField.present ? statusField.value : undefined;

  const poolById = new Map();
  for (const item of safePool) {
    if (ownProp.call(item, 'id') && !poolById.has(item.id)) {
      poolById.set(item.id, item);
    }
  }

  const zeros = zeroCoverage(required);
  let sc = zeros.sc;
  let oc = zeros.oc;
  let qc = zeros.qc;
  let redundancy = 0;
  let sources = 0;
  let authority = 0;
  if (ids.length > 0) {
    const scored = coverageOfIds(ids, safePool, safeInstance);
    sc = scored.sc;
    oc = scored.oc;
    qc = scored.qc;
    redundancy = scored.redundancy;
    sources = scored.sources;
    authority = scored.authority;
  }
  const dual = isDual(sc ?? 1, oc ?? 1, qc ?? 1, required, safeLimits);
  const abstained = mode === 'kar' ? status !== 'SATISFIED' : ids.length === 0;
  const claimsSufficient = !abstained;
  const feasible =
    minimumFeasibleSize(safePool, safeInstance, safeLimits) !== null;
  const selected = ids.map((id) => poolById.get(id));
  const unrequested = selected.filter((item) => {
    if (!item) return false;
    if (!ownProp.call(item, 'relation')) return false;
    const relation = item.relation;
    if (relation === 'irrelevant') return true;
    if (required.opposition.length === 0 && relation === 'contradict')
      return true;
    if (required.qualifiers.length === 0 && relation === 'qualify') return true;
    return false;
  }).length;
  return {
    status: status ?? (ids.length ? 'RETURNED' : 'EMPTY'),
    ids,
    size: ids.length,
    sc,
    oc,
    qc,
    dual,
    redundancy,
    sources,
    authority,
    claimsSufficient,
    falseSufficient: claimsSufficient && dual === 0,
    falseAbsence: abstained && feasible,
    unrequested,
    independent: selected.some(
      (item) =>
        item !== undefined &&
        ownProp.call(item, 'sourceId') &&
        item.sourceId === 'regulator-memo'
    ),
  };
}

function topByScore(pool, K) {
  return pool
    .slice()
    .sort((a, b) => b.score - a.score || a.blockId - b.blockId)
    .slice(0, K)
    .map((item) => item.id);
}

function mmrIds(pool, poolByBlockId, K, diversifyAndDedupe) {
  assertFunction(diversifyAndDedupe, 'diversifyAndDedupe');
  const hits = pool.map((item) => ({
    blockId: item.blockId,
    score: item.score,
    text: item.text,
    source: item.sourceId,
  }));
  let rawSelected;
  try {
    rawSelected = diversifyAndDedupe(hits, { k: K });
  } catch (err) {
    throw new TypeError('diversifyAndDedupe threw', { cause: err });
  }
  const selectedHits = assertArrayCopy(rawSelected, 'diversifyAndDedupe()');
  return selectedHits.map((hit, idx) => {
    const blockField = safeOwnRead(hit, 'blockId');
    if (!blockField.ok || !blockField.present) {
      throw new TypeError(`MMR hit[${idx}].blockId is required`);
    }
    const item = poolByBlockId.get(blockField.value);
    if (!item) {
      throw new Error(
        `MMR returned unknown block ${safeFormatValue(blockField.value)}`
      );
    }
    return item.id;
  });
}

function kar(kind, pool, instance, limits) {
  const selected =
    kind === 'oracle'
      ? selectOracle(pool, instance, limits)
      : selectGreedy(pool, instance, limits);
  return metricCell(selected, pool, instance, limits, 'kar');
}

function baseline(ids, pool, instance, limits) {
  return metricCell(
    { ids, status: ids.length ? 'RETURNED' : 'EMPTY' },
    pool,
    instance,
    limits,
    'baseline'
  );
}

export function unionByScore(pools) {
  const poolLists = assertArrayCopy(pools, 'pools');
  const map = new Map();
  let totalItems = 0;
  for (let pIndex = 0; pIndex < poolLists.length; pIndex += 1) {
    const pool = assertArrayCopy(poolLists[pIndex], `pools[${pIndex}]`);
    totalItems += pool.length;
    if (totalItems > MAX_ARRAY_ITEMS) {
      throw new RangeError(
        `Total items across pools exceeds maximum ${MAX_ARRAY_ITEMS}`
      );
    }
    for (let i = 0; i < pool.length; i += 1) {
      const item = cloneOwnRecord(pool[i], `pools[${pIndex}][${i}]`);
      if (!ownProp.call(item, 'id')) {
        throw new TypeError(`pools[${pIndex}][${i}].id is required`);
      }
      const score = assertFiniteNumber(
        item.score,
        `pools[${pIndex}][${i}].score`
      );
      const blockId = assertNonNegativeInt(
        item.blockId,
        `pools[${pIndex}][${i}].blockId`
      );
      const normalized = { ...item, score, blockId };
      const existing = map.get(normalized.id);
      if (
        !existing ||
        normalized.score > existing.score ||
        (normalized.score === existing.score &&
          normalized.blockId < existing.blockId)
      ) {
        map.set(normalized.id, normalized);
      }
    }
  }
  return [...map.values()].sort(
    (a, b) => b.score - a.score || a.blockId - b.blockId
  );
}

export function poolRecall(pool, instance) {
  const safePool = snapshotPool(pool, 'pool');
  const required = readRequiredLists(instance);
  const safeInstance = { required };
  if (safePool.length === 0) {
    const zeros = zeroCoverage(required);
    return { support: zeros.sc, opposition: zeros.oc, qualifier: zeros.qc };
  }
  const ids = safePool.map((item, idx) => {
    if (!ownProp.call(item, 'id')) {
      throw new TypeError(`pool[${idx}].id is required`);
    }
    return item.id;
  });
  const covered = coverageOfIds(ids, safePool, safeInstance);
  return {
    support: covered.sc,
    opposition: covered.oc,
    qualifier: covered.qc,
  };
}

export function oppositionRanks(scored, instance) {
  const scoredList = assertArrayCopy(scored, 'scored');
  const required = readRequiredLists(instance);
  const count = required.opposition.length;
  if (count === 0) return { first: null, full: null };
  let mask = 0;
  let first = null;
  let full = null;
  for (let index = 0; index < scoredList.length; index += 1) {
    const maskField = safeOwnRead(scoredList[index], 'mask');
    if (
      !maskField.ok ||
      !maskField.present ||
      !isObjectRecord(maskField.value)
    ) {
      throw new TypeError(`scored[${index}].mask must be an object`);
    }
    const oMask = readMaskInt(maskField.value, 'o', `scored[${index}]`);
    if (oMask !== 0 && first === null) first = index + 1;
    mask = (mask | oMask) >>> 0;
    if (full === null && bitCount(mask) === count) full = index + 1;
  }
  return { first, full };
}

export function ndcgAtK(idsInRankOrder, pool, K) {
  const rankIds = assertArrayCopy(idsInRankOrder, 'idsInRankOrder');
  const poolList = assertArrayCopy(pool, 'pool');
  const budget = assertNonNegativeInt(K, 'K');
  if (budget === 0) return null;

  const gainOf = new Map();
  for (let index = 0; index < poolList.length; index += 1) {
    const idField = safeOwnRead(poolList[index], 'id');
    const maskField = safeOwnRead(poolList[index], 'mask');
    if (
      !idField.ok ||
      !idField.present ||
      !maskField.ok ||
      !maskField.present ||
      !isObjectRecord(maskField.value)
    ) {
      throw new TypeError(`pool[${index}] must have own id and mask object`);
    }
    const gain =
      bitCount(readMaskInt(maskField.value, 's', `pool[${index}]`)) +
      bitCount(readMaskInt(maskField.value, 'o', `pool[${index}]`)) +
      bitCount(readMaskInt(maskField.value, 'q', `pool[${index}]`));
    gainOf.set(idField.value, gain);
  }
  const gains = [...gainOf.values()].sort((a, b) => b - a).slice(0, budget);
  const ideal = dcg(gains);
  if (ideal === 0) return null;
  const uniqueRankIds = [];
  const seenIds = new Set();
  for (let i = 0; i < rankIds.length && uniqueRankIds.length < budget; i += 1) {
    const id = rankIds[i];
    if (seenIds.has(id)) continue;
    seenIds.add(id);
    uniqueRankIds.push(id);
  }
  const actual = dcg(uniqueRankIds.map((id) => gainOf.get(id) ?? 0));
  return actual / ideal;
}

function dcg(gains) {
  let sum = 0;
  for (let index = 0; index < gains.length; index += 1) {
    sum += gains[index] / Math.log2(index + 2);
  }
  return sum;
}

export function evaluatePrepared(
  instance,
  scored,
  ceiling,
  counterScored,
  qualifierScored,
  productionHitsByK,
  diversifyAndDedupe
) {
  const required = readRequiredLists(instance);
  const idField = safeOwnRead(instance, 'id');
  if (!idField.ok) {
    throw new TypeError('Unable to read instance.id');
  }
  const instanceId = idField.present ? idField.value : undefined;

  const passagesField = safeOwnRead(instance, 'passages');
  if (!passagesField.ok || !passagesField.present) {
    throw new TypeError('instance.passages must be an array');
  }
  const corpusSize = assertArrayLength(
    passagesField.value,
    'instance.passages'
  );

  // Validate productionHitsByK is a real Map up-front
  readMapEntry(productionHitsByK, BUDGETS[0], 'productionHitsByK');

  const scoredList = snapshotPool(scored, 'scored');
  const ceilingList = snapshotPool(ceiling, 'ceiling');
  const counterList = snapshotPool(counterScored, 'counterScored');
  const qualifierList = snapshotPool(qualifierScored, 'qualifierScored');

  const ceilingByBlockId = new Map();
  for (let i = 0; i < ceilingList.length; i += 1) {
    const entry = ceilingList[i];
    if (!ownProp.call(entry, 'blockId') || !ownProp.call(entry, 'id')) {
      throw new TypeError(`ceiling[${i}] must have own blockId and id`);
    }
    if (!ceilingByBlockId.has(entry.blockId)) {
      ceilingByBlockId.set(entry.blockId, entry);
    }
  }

  const safeInstance = { required };
  for (const key of ['tau', 'gamma', 'qTau']) {
    const field = safeOwnRead(instance, key);
    if (!field.ok) {
      throw new TypeError(`Unable to read instance.${key}`);
    }
    if (field.present && field.value !== undefined) {
      safeInstance[key] = assertNonNegativeFiniteNumber(
        field.value,
        `instance.${key}`
      );
    }
  }

  const byK = {};
  for (const K of BUDGETS) {
    const limits = limitsFor(safeInstance, K);
    const rawProduction = readMapEntry(
      productionHitsByK,
      K,
      'productionHitsByK'
    );
    const productionList =
      rawProduction === undefined || rawProduction === null
        ? []
        : assertArrayCopy(rawProduction, `productionHitsByK.get(${K})`);
    const productionIds = productionList.map((hit, idx) => {
      const blockField = safeOwnRead(hit, 'blockId');
      if (!blockField.ok || !blockField.present) {
        throw new TypeError(`production hit[${idx}].blockId is required`);
      }
      const item = ceilingByBlockId.get(blockField.value);
      if (!item) {
        throw new Error(
          `Production hit ${safeFormatValue(blockField.value)} missing from ceiling on ${safeFormatValue(instanceId)}`
        );
      }
      return item.id;
    });
    byK[K] = {
      B0: baseline(topByScore(scoredList, K), scoredList, safeInstance, limits),
      B1: baseline(productionIds, ceilingList, safeInstance, limits),
      B1pool:
        K === 5
          ? baseline(
              mmrIds(ceilingList, ceilingByBlockId, K, diversifyAndDedupe),
              ceilingList,
              safeInstance,
              limits
            )
          : null,
      ORACLE: kar('oracle', ceilingList, safeInstance, limits),
      GREEDY: kar('greedy', ceilingList, safeInstance, limits),
    };
    byK[K].B0.ndcg = ndcgAtK(byK[K].B0.ids, ceilingList, K);
    byK[K].ORACLE.ndcg = ndcgAtK(byK[K].ORACLE.ids, ceilingList, K);
  }

  const lexical = {};
  const dual = {};
  const unitedByDepth = new Map();
  for (const depth of DEPTHS) {
    const queryPool = scoredList.slice(0, depth);
    const united = unionByScore([queryPool, counterList.slice(0, depth)]);
    unitedByDepth.set(depth, united);
    lexical[depth] = {};
    dual[depth] = {};
    for (const K of BUDGETS) {
      const limits = limitsFor(safeInstance, K);
      lexical[depth][K] = {
        ORACLE: kar('oracle', queryPool, safeInstance, limits),
        GREEDY: kar('greedy', queryPool, safeInstance, limits),
      };
      dual[depth][K] = {
        ORACLE: kar('oracle', united, safeInstance, limits),
        GREEDY: kar('greedy', united, safeInstance, limits),
        TOPK: baseline(topByScore(united, K), united, safeInstance, limits),
      };
    }
  }

  const probePool = unionByScore([
    scoredList.slice(0, 50),
    counterList.slice(0, 50),
    qualifierList.slice(0, 50),
  ]);
  const qualifierProbe = {};
  for (const K of BUDGETS) {
    qualifierProbe[K] = kar(
      'oracle',
      probePool,
      safeInstance,
      limitsFor(safeInstance, K)
    );
  }

  const candidateRecall = {};
  const counterRecall = {};
  for (const depth of DEPTHS) {
    candidateRecall[depth] = poolRecall(
      scoredList.slice(0, depth),
      safeInstance
    );
    counterRecall[depth] = poolRecall(unitedByDepth.get(depth), safeInstance);
  }

  return {
    byK,
    lexical,
    dual,
    qualifierProbe,
    candidateRecall,
    counterRecall,
    ranks: oppositionRanks(scoredList, safeInstance),
    counterRanks: oppositionRanks(
      unionByScore([scoredList, counterList]),
      safeInstance
    ),
    corpusSize,
    scoredCount: scoredList.length,
  };
}

export function sensitivityOracle(ceiling, instance, K, tau, gamma) {
  const ceilingList = snapshotPool(ceiling, 'ceiling');
  const required = readRequiredLists(instance);
  const safeInstance = { required };
  const budget = assertNonNegativeInt(K, 'K');
  const safeTau = assertNonNegativeFiniteNumber(tau, 'tau');
  const safeGamma = assertNonNegativeFiniteNumber(gamma, 'gamma');
  const limits = { K: budget, tau: safeTau, gamma: safeGamma, qTau: safeGamma };
  return kar('oracle', ceilingList, safeInstance, limits);
}
