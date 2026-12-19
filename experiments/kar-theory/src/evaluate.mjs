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
const ownProp = Object.prototype.hasOwnProperty;

function isObjectRecord(value) {
  if (value === null || typeof value !== 'object') return false;
  try {
    return !Array.isArray(value);
  } catch {
    return false;
  }
}

function safeOwnRead(record, key) {
  if (!isObjectRecord(record)) {
    return { ok: false, present: false, value: undefined };
  }
  try {
    if (!ownProp.call(record, key)) {
      return { ok: true, present: false, value: undefined };
    }
    return { ok: true, present: true, value: record[key] };
  } catch {
    return { ok: false, present: false, value: undefined };
  }
}

function assertArrayCopy(value, label, maxLength = MAX_ARRAY_ITEMS) {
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
  const items = [];
  for (let index = 0; index < length; index += 1) {
    let hasIndex = false;
    try {
      hasIndex = ownProp.call(value, index);
    } catch {
      throw new TypeError(`Unable to read ${label}[${index}]`);
    }
    if (!hasIndex) {
      throw new TypeError(
        `${label} must not contain sparse holes at index ${index}`
      );
    }
    try {
      items.push(value[index]);
    } catch {
      throw new TypeError(`Unable to read ${label}[${index}]`);
    }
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
    if (field.present) out[key] = field.value;
  }
  return out;
}

function readMaskInt(maskObj, key, label) {
  const field = safeOwnRead(maskObj, key);
  if (!field.ok || !field.present) {
    throw new TypeError(`${label}.mask.${key} must be a finite integer`);
  }
  return assertNonNegativeInt(field.value, `${label}.mask.${key}`);
}

export function prepareCorpus(instance, tokenize, factMask) {
  if (!isObjectRecord(instance)) {
    throw new TypeError('instance must be an object');
  }
  if (typeof tokenize !== 'function') {
    throw new TypeError('tokenize must be a function');
  }
  if (typeof factMask !== 'function') {
    throw new TypeError('factMask must be a function');
  }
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
      ownProp.call(copy, 'authority') && copy.authority !== undefined
        ? assertFiniteNumber(
            copy.authority,
            `instance.passages[${blockId}].authority`
          )
        : 0;
    let rawTokens;
    try {
      rawTokens = tokenize(copy.text);
    } catch {
      throw new TypeError('tokenize threw while processing passage text');
    }
    const tokenList = assertArrayCopy(rawTokens, 'tokenize(passage.text)');
    const tokenTerms = [];
    for (const token of tokenList) {
      const termRead = safeOwnRead(token, 'term');
      if (
        termRead.ok &&
        termRead.present &&
        typeof termRead.value === 'string'
      ) {
        tokenTerms.push(termRead.value);
      }
    }
    let mask;
    try {
      mask = factMask(copy, instance);
    } catch {
      throw new TypeError('factMask threw while processing passage');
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
        `Ranked block ${blockId} has doc id ${String(id)} with no fixture passage`
      );
    }
    return { ...item, score, blockId };
  });

  const seen = new Set(scored.map((item) => item.id));
  const rest = normalizedItems
    .filter((item) => !seen.has(item.id))
    .map((item) => ({ ...item, score: 0 }))
    .sort((a, b) => a.blockId - b.blockId);
  return { scored, ceiling: scored.concat(rest) };
}

function limitsFor(instance, K, override = {}) {
  const budget = assertNonNegativeInt(K, 'K');
  const overrideObj = isObjectRecord(override) ? override : {};
  const readLimit = (key) => {
    const ov = safeOwnRead(overrideObj, key);
    if (ov.ok && ov.present && ov.value !== undefined) {
      return assertFiniteNumber(ov.value, `override.${key}`);
    }
    const inst = safeOwnRead(instance, key);
    if (inst.ok && inst.present && inst.value !== undefined) {
      return assertFiniteNumber(inst.value, `instance.${key}`);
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

export function metricCell(selection, pool, instance, limits, mode) {
  if (!isObjectRecord(selection)) {
    throw new TypeError('selection must be an object');
  }
  const poolList = assertArrayCopy(pool, 'pool');
  const required = readRequiredLists(instance);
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
    tau: assertFiniteNumber(tauRead.value, 'limits.tau'),
    gamma: assertFiniteNumber(gammaRead.value, 'limits.gamma'),
    qTau: assertFiniteNumber(qTauRead.value, 'limits.qTau'),
  };

  const idsField = safeOwnRead(selection, 'ids');
  if (!idsField.ok) {
    throw new TypeError('Unable to read selection.ids');
  }
  const ids =
    !idsField.present || idsField.value === undefined
      ? []
      : assertArrayCopy(idsField.value, 'selection.ids');
  const statusField = safeOwnRead(selection, 'status');
  if (!statusField.ok) {
    throw new TypeError('Unable to read selection.status');
  }
  const status = statusField.present ? statusField.value : undefined;

  const zeros = zeroCoverage(required);
  let sc = zeros.sc;
  let oc = zeros.oc;
  let qc = zeros.qc;
  let redundancy = 0;
  let sources = 0;
  let authority = 0;
  if (ids.length > 0) {
    const scored = coverageOfIds(ids, poolList, instance);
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
  const feasible = minimumFeasibleSize(poolList, instance, safeLimits) !== null;
  const selected = ids.map((id) =>
    poolList.find((item) => {
      const idRead = safeOwnRead(item, 'id');
      return idRead.ok && idRead.present && idRead.value === id;
    })
  );
  const unrequested = selected.filter((item) => {
    if (!item) return false;
    const relRead = safeOwnRead(item, 'relation');
    if (!relRead.ok || !relRead.present) return false;
    const relation = relRead.value;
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
    independent: selected.some((item) => {
      const srcRead = safeOwnRead(item, 'sourceId');
      return (
        srcRead.ok && srcRead.present && srcRead.value === 'regulator-memo'
      );
    }),
  };
}

function topByScore(pool, K) {
  return pool
    .slice()
    .sort((a, b) => b.score - a.score || a.blockId - b.blockId)
    .slice(0, K)
    .map((item) => item.id);
}

function mmrIds(pool, K, diversifyAndDedupe) {
  if (typeof diversifyAndDedupe !== 'function') {
    throw new TypeError('diversifyAndDedupe must be a function');
  }
  const hits = pool.map((item) => ({
    blockId: item.blockId,
    score: item.score,
    text: item.text,
    source: item.sourceId,
  }));
  return diversifyAndDedupe(hits, { k: K }).map((hit) => {
    const item = pool.find((entry) => entry.blockId === hit.blockId);
    if (!item) throw new Error(`MMR returned unknown block ${hit.blockId}`);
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
  for (let pIndex = 0; pIndex < poolLists.length; pIndex += 1) {
    const pool = assertArrayCopy(poolLists[pIndex], `pools[${pIndex}]`);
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
  const poolList = assertArrayCopy(pool, 'pool');
  const required = readRequiredLists(instance);
  if (poolList.length === 0) {
    const zeros = zeroCoverage(required);
    return { support: zeros.sc, opposition: zeros.oc, qualifier: zeros.qc };
  }
  const covered = coverageOfIds(
    poolList.map((item, idx) => {
      const idRead = safeOwnRead(item, 'id');
      if (!idRead.ok || !idRead.present) {
        throw new TypeError(`pool[${idx}].id is required`);
      }
      return idRead.value;
    }),
    poolList,
    instance
  );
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
    mask |= oMask;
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
  const actual = dcg(rankIds.slice(0, budget).map((id) => gainOf.get(id) ?? 0));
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
  readRequiredLists(instance);
  const scoredList = assertArrayCopy(scored, 'scored');
  const ceilingList = assertArrayCopy(ceiling, 'ceiling');
  const counterList = assertArrayCopy(counterScored, 'counterScored');
  const qualifierList = assertArrayCopy(qualifierScored, 'qualifierScored');
  const passagesField = safeOwnRead(instance, 'passages');
  if (!passagesField.ok || !passagesField.present) {
    throw new TypeError('instance.passages must be an array');
  }
  const passagesList = assertArrayCopy(
    passagesField.value,
    'instance.passages'
  );

  const byK = {};
  for (const K of BUDGETS) {
    const limits = limitsFor(instance, K);
    let production = [];
    if (productionHitsByK !== null && productionHitsByK !== undefined) {
      let getter;
      try {
        getter = productionHitsByK.get;
      } catch {
        throw new TypeError('Unable to read productionHitsByK');
      }
      if (typeof getter === 'function') {
        try {
          production = getter.call(productionHitsByK, K) ?? [];
        } catch {
          throw new TypeError('Unable to read productionHitsByK');
        }
      }
    }
    const productionList = assertArrayCopy(
      production,
      `productionHitsByK.get(${K})`
    );
    const productionIds = productionList.map((hit, idx) => {
      const blockField = safeOwnRead(hit, 'blockId');
      if (!blockField.ok || !blockField.present) {
        throw new TypeError(`production hit[${idx}].blockId is required`);
      }
      const item = ceilingList.find(
        (entry) => entry.blockId === blockField.value
      );
      if (!item) {
        throw new Error(
          `Production hit ${blockField.value} missing from ceiling on ${instance.id}`
        );
      }
      return item.id;
    });
    byK[K] = {
      B0: baseline(topByScore(scoredList, K), scoredList, instance, limits),
      B1: baseline(productionIds, ceilingList, instance, limits),
      B1pool:
        K === 5
          ? baseline(
              mmrIds(ceilingList, K, diversifyAndDedupe),
              ceilingList,
              instance,
              limits
            )
          : null,
      ORACLE: kar('oracle', ceilingList, instance, limits),
      GREEDY: kar('greedy', ceilingList, instance, limits),
    };
    byK[K].B0.ndcg = ndcgAtK(byK[K].B0.ids, ceilingList, K);
    byK[K].ORACLE.ndcg = ndcgAtK(byK[K].ORACLE.ids, ceilingList, K);
  }

  const lexical = {};
  const dual = {};
  for (const depth of DEPTHS) {
    const queryPool = scoredList.slice(0, depth);
    const united = unionByScore([queryPool, counterList.slice(0, depth)]);
    lexical[depth] = {};
    dual[depth] = {};
    for (const K of BUDGETS) {
      const limits = limitsFor(instance, K);
      lexical[depth][K] = {
        ORACLE: kar('oracle', queryPool, instance, limits),
        GREEDY: kar('greedy', queryPool, instance, limits),
      };
      dual[depth][K] = {
        ORACLE: kar('oracle', united, instance, limits),
        GREEDY: kar('greedy', united, instance, limits),
        TOPK: baseline(topByScore(united, K), united, instance, limits),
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
      instance,
      limitsFor(instance, K)
    );
  }

  const candidateRecall = {};
  const counterRecall = {};
  for (const depth of DEPTHS) {
    candidateRecall[depth] = poolRecall(scoredList.slice(0, depth), instance);
    counterRecall[depth] = poolRecall(
      unionByScore([scoredList.slice(0, depth), counterList.slice(0, depth)]),
      instance
    );
  }

  return {
    byK,
    lexical,
    dual,
    qualifierProbe,
    candidateRecall,
    counterRecall,
    ranks: oppositionRanks(scoredList, instance),
    counterRanks: oppositionRanks(
      unionByScore([scoredList, counterList]),
      instance
    ),
    corpusSize: passagesList.length,
    scoredCount: scoredList.length,
  };
}

export function sensitivityOracle(ceiling, instance, K, tau, gamma) {
  const ceilingList = assertArrayCopy(ceiling, 'ceiling');
  readRequiredLists(instance);
  const budget = assertNonNegativeInt(K, 'K');
  const safeTau = assertFiniteNumber(tau, 'tau');
  const safeGamma = assertFiniteNumber(gamma, 'gamma');
  const limits = { K: budget, tau: safeTau, gamma: safeGamma, qTau: safeGamma };
  return kar('oracle', ceilingList, instance, limits);
}
