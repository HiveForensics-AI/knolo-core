import { types } from 'node:util';

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_KEYS = Object.keys;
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
  if (value === null || typeof value !== 'object') return false;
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

function ownRecord(record, key) {
  const val = readOwn(record, key);
  return isPlainRecord(val) ? val : null;
}

function safeEntries(record) {
  if (record === null || record === undefined) return [];
  let keys;
  try {
    keys = OBJ_KEYS(record);
  } catch {
    return [];
  }
  const out = [];
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    out.push([key, readOwn(record, key)]);
  }
  return out;
}

function isFiniteNonNegZero(value) {
  return (
    typeof value === 'number' && Number.isFinite(value) && !Object.is(value, -0)
  );
}

function formatFixedSafe(value, digits) {
  const formatted = value.toFixed(digits);
  return /^-0(?:\.0+)?$/.test(formatted) ? (0).toFixed(digits) : formatted;
}

function escapeCell(value, fallback = '') {
  let text;
  if (typeof value === 'string') {
    text = value;
  } else if (isFiniteNonNegZero(value)) {
    text = String(value);
  } else if (typeof value === 'boolean') {
    text = String(value);
  } else {
    return fallback;
  }
  return text.replace(/[\r\n]+/g, ' ').replace(/\|/g, '\\|');
}

function fmtPoints(value) {
  if (!isFiniteNonNegZero(value)) return 'n/a';
  const scaled = value * 100;
  if (!Number.isFinite(scaled)) return 'n/a';
  return `${formatFixedSafe(scaled, 1)} points`;
}

function readCi95(ci95) {
  if (!safeIsArray(ci95)) return null;
  let len;
  try {
    len = ci95.length;
  } catch {
    return null;
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len !== 2 ||
    Object.is(len, -0)
  ) {
    return null;
  }
  let lo;
  let hi;
  try {
    if (
      !REFLECT_APPLY(HAS_OWN, ci95, [0]) ||
      !REFLECT_APPLY(HAS_OWN, ci95, [1])
    ) {
      return null;
    }
    lo = ci95[0];
    hi = ci95[1];
  } catch {
    return null;
  }
  if (!isFiniteNonNegZero(lo) || !isFiniteNonNegZero(hi)) return null;
  return [lo, hi];
}

function pct(point) {
  if (!isPlainRecord(point)) return 'n/a';
  const mean = readOwn(point, 'mean');
  const n = readOwn(point, 'n');
  if (
    !isFiniteNonNegZero(mean) ||
    typeof n !== 'number' ||
    !Number.isSafeInteger(n) ||
    n <= 0 ||
    Object.is(n, -0)
  ) {
    return 'n/a';
  }
  const scaledMean = mean * 100;
  if (!Number.isFinite(scaledMean)) return 'n/a';
  const bounds = readCi95(readOwn(point, 'ci95'));
  let ci = '';
  if (bounds) {
    const lo = bounds[0] * 100;
    const hi = bounds[1] * 100;
    if (Number.isFinite(lo) && Number.isFinite(hi)) {
      ci = ` [${formatFixedSafe(lo, 1)}, ${formatFixedSafe(hi, 1)}]`;
    }
  }
  return `${formatFixedSafe(scaledMean, 1)}%${ci} n=${n}`;
}

function num(point, digits = 1) {
  if (!isPlainRecord(point)) return 'n/a';
  const mean = readOwn(point, 'mean');
  const n = readOwn(point, 'n');
  if (
    !isFiniteNonNegZero(mean) ||
    typeof n !== 'number' ||
    !Number.isSafeInteger(n) ||
    n <= 0 ||
    Object.is(n, -0) ||
    typeof digits !== 'number' ||
    !Number.isSafeInteger(digits) ||
    digits < 0 ||
    digits > 20 ||
    Object.is(digits, -0)
  ) {
    return 'n/a';
  }
  return `${formatFixedSafe(mean, digits)} n=${n}`;
}

function row(splitObj, split, method) {
  const block = splitObj ? ownRecord(splitObj, method) : null;
  if (!block) return '';
  const disconnect =
    split === 'holdout'
      ? pct(readOwn(block, 'disconnect'))
      : pct(readOwn(block, 'scenarioD'));
  return `| ${method} | ${pct(readOwn(block, 'support'))} | ${pct(readOwn(block, 'opposition'))} | ${pct(readOwn(block, 'qualifier'))} | ${pct(readOwn(block, 'temporal'))} | ${disconnect} |`;
}

export function renderReport(summary) {
  if (!isPlainRecord(summary)) {
    throw new TypeError('renderReport requires a plain summary object.');
  }
  const decision = ownRecord(summary, 'decision') ?? {};
  const rawLabel = readOwn(decision, 'label');
  const label =
    typeof rawLabel === 'string' ? escapeCell(rawLabel) : 'INCONCLUSIVE';
  const rawCandidate = readOwn(decision, 'candidate');
  const candidate =
    typeof rawCandidate === 'string' ? escapeCell(rawCandidate) : 's1';
  const rawS2Status = readOwn(summary, 's2Status');
  const s2Status =
    typeof rawS2Status === 'string' ? escapeCell(rawS2Status) : 'NOT_RUN';
  const methods = [
    'b0',
    'b1',
    'b2',
    'b3',
    's0',
    's1',
    ...(s2Status === 'RUN' ? ['s2'] : []),
    'oracle',
  ];
  const best = escapeCell(readOwn(summary, 'best'), 's1');
  const ablations = ownRecord(summary, 'ablations') ?? {};
  const ablationRows = safeEntries(ablations).map(
    ([name, block]) =>
      `| ${escapeCell(name)} | ${pct(ownProp(block, 'developmentOpposition'))} | ${pct(ownProp(block, 'scenarioD'))} | ${pct(ownProp(block, 'holdoutOpposition'))} | ${pct(ownProp(block, 'holdoutQualifier'))} | ${pct(ownProp(block, 'holdoutSupport'))} | ${pct(ownProp(block, 'holdoutTemporal'))} |`
  );
  const audits = ownRecord(summary, 'audits') ?? {};
  const s0Audit = ownRecord(audits, 's0') ?? {};
  const s1Audit = ownRecord(audits, 's1') ?? {};
  const s2Audit = ownRecord(audits, 's2');
  const s1Bytes = ownRecord(s1Audit, 'bytes');
  const s1PackBytes = ownRecord(s1Audit, 'packBytes');
  const s1Median = s1Bytes ? readOwn(s1Bytes, 'median') : undefined;
  const s1PackMedian = s1PackBytes ? readOwn(s1PackBytes, 'median') : undefined;
  const ship = isFiniteNonNegZero(s1Median) && s1Median <= 262144;
  const counts = ownRecord(summary, 'counts') ?? {};
  const development = ownRecord(summary, 'development');
  const holdout = ownRecord(summary, 'holdout') ?? {};
  const holdoutS1 = ownRecord(holdout, 's1') ?? {};
  const holdoutS2 = ownRecord(holdout, 's2');
  const damage = ownRecord(summary, 'damage') ?? {};
  const damageS1 = ownRecord(damage, 's1') ?? {};
  const damageS2 = ownRecord(damage, 's2');
  const selector = ownRecord(summary, 'selector') ?? {};
  const model = ownRecord(summary, 'model');
  const modelName = model ? readOwn(model, 'model') : undefined;
  const determinism = ownRecord(summary, 'determinism') ?? {};
  const proof = ownRecord(summary, 'proof') ?? {};
  const compilerClassification =
    ownRecord(summary, 'compilerClassification') ?? {};
  const s1Relations = ownRecord(s1Audit, 'relations') ?? {};
  const s2Relations = (s2Audit && ownRecord(s2Audit, 'relations')) ?? {};
  const mismatches = escapeCell(readOwn(determinism, 'mismatches'), 'n/a');
  const formatRelTotals = (relObj) =>
    safeEntries(relObj)
      .map(([key, value]) => `${escapeCell(key)} ${escapeCell(value, 'n/a')}`)
      .join(', ') || 'none';
  return `# KAR Experiment 4 — Committed Evidence Semantics

## Decision

**${label}**

Candidate method: \`${candidate}\`. Holdout gates ${readOwn(decision, 'holdoutPass') ? 'passed' : 'failed'}. Development gates ${readOwn(decision, 'devPass') ? 'passed' : 'failed'}. Damage gate ${readOwn(decision, 'damagePass') ? 'passed' : 'failed'}. Query-time determinism mismatches: ${mismatches}.

Can Knolo move semantic interpretation to Knowledge Image construction, commit the resulting evidence relationships, and then perform deterministic opposition and qualification discovery at query time?

${
  label === 'CURRENT_KAR_DIRECTION_NO_GO'
    ? 'On this benchmark, committed semantic compilation did not materially improve discovery of the disconnected evidence.'
    : 'The frozen semantic artifact supports deterministic query-time frontier retrieval, and the measured gain comes from relationships committed before the query is seen.'
}

If yes, does the evidence now justify writing the formal KAR mathematical specification?

${
  label === 'GO_TO_KAR_SPEC'
    ? 'The holdout gates, the semantic-disconnection cases, the damage bound, and query-time determinism all passed. That is enough evidence to write the specification later. This experiment does not write it.'
    : 'The evidence does not justify writing the formal KAR specification in this state. This experiment does not write it.'
}

## What was frozen

Compiler files \`lexicon.mjs\`, \`compile.mjs\`, \`activate.mjs\`, \`canonicalize.mjs\`, and \`s2.mjs\` were hashed before holdout scoring. The runner refuses to score queries if that hash changes. The hash was refreshed before the official run so a dropped local-model connection is retried and generation length is capped. The prompt text, the lexicon, and the relation rules were not changed.

S1 is a ${escapeCell(readOwn(compilerClassification, 's1'), 'n/a')}. S2 is ${escapeCell(readOwn(compilerClassification, 's2'), 'n/a')}.

S2 status: ${s2Status}.
${model && typeof modelName === 'string' && modelName.length > 0 ? `Provider ${escapeCell(readOwn(model, 'provider'), 'n/a')}, model ${escapeCell(modelName)}, digest ${escapeCell(readOwn(model, 'digest'), 'n/a')}, temperature ${escapeCell(readOwn(model, 'temperature'), 'n/a')}, prompt ${escapeCell(readOwn(model, 'promptDigest'), 'n/a')}, compiler ${escapeCell(readOwn(model, 'compiler'), 'n/a')}. Model calls ${escapeCell(readOwn(model, 'calls'), '0')}, cache hits ${escapeCell(readOwn(model, 'cacheHits'), '0')}, parse failures ${escapeCell(readOwn(model, 'failures'), '0')}.` : ''}

Pre-registered gates, unchanged after the run: opposition recall at 50 ≥ 90%, qualifier recall at 50 ≥ 85%, scenario D or holdout disconnection ≥ 75%, support recall drops no more than 5 points, damage at 10 ≤ 10% for unrequested opposition and qualifiers, query-time mismatches = 0. Development and holdout must both clear the recall gates for \`GO_TO_KAR_SPEC\`.

## Development benchmark

Adversarial n=${escapeCell(readOwn(counts, 'adversarial'), '0')}. Scenario D n=${escapeCell(readOwn(counts, 'scenarioD'), '0')}. The oracle column is an evaluation ceiling. It is not a retrieval method.

| Method | Support@50 | Opposition@50 | Qualifier@50 | Temporal@50 | Scenario D opposition |
| --- | --- | --- | --- | --- | --- |
${methods
  .map((method) => row(development, 'development', method))
  .filter(Boolean)
  .join('\n')}

B0 is current lexical retrieval. B1 is lexical retrieval plus MMR. B2 is current claim-graph expansion. B3 is Experiment 3 blind activation. S0 is that same production graph projected into the experimental image. S1 is the deterministic compiler. S2 is the model-assisted compiler when it ran.

## Holdout benchmark

Holdout n=${escapeCell(readOwn(counts, 'holdout'), '0')}. Disconnect cases n=${escapeCell(readOwn(counts, 'holdoutDisconnect'), '0')}. Qualifier-required n=${escapeCell(readOwn(counts, 'holdoutQualifier'), '0')}. Temporal n=${escapeCell(readOwn(counts, 'holdoutTemporal'), '0')}. Domains: commercial contracts, software policy, and equipment operations. Seed ${escapeCell(readOwn(summary, 'holdoutSeed'), 'n/a')}.

| Method | Support@50 | Opposition@50 | Qualifier@50 | Temporal@50 | Disconnect opposition |
| --- | --- | --- | --- | --- | --- |
${methods
  .map((method) => row(holdout, 'holdout', method))
  .filter(Boolean)
  .join('\n')}

In-lexicon opposition for S1: ${pct(readOwn(holdoutS1, 'inLexiconOpposition'))}. Stress opposition for S1: ${pct(readOwn(holdoutS1, 'stressOpposition'))}. In-lexicon qualifiers for S1: ${pct(readOwn(holdoutS1, 'inLexiconQualifier'))}. Stress qualifiers for S1: ${pct(readOwn(holdoutS1, 'stressQualifier'))}.
${holdoutS2 ? `In-lexicon opposition for S2: ${pct(readOwn(holdoutS2, 'inLexiconOpposition'))}. Stress opposition for S2: ${pct(readOwn(holdoutS2, 'stressOpposition'))}. In-lexicon qualifiers for S2: ${pct(readOwn(holdoutS2, 'inLexiconQualifier'))}. Stress qualifiers for S2: ${pct(readOwn(holdoutS2, 'stressQualifier'))}.` : ''}

The stress stratum uses paraphrases that are absent from the frozen alias list. It is reported separately and was not removed after the run.

## Negative control

Instances n=${escapeCell(readOwn(counts, 'negative'), '0')}. Corpus size ${escapeCell(readOwn(counts, 'negativeCorpus'), '0')}. Damage is method inclusion minus baseline inclusion at depth 10.

| Method | Baseline opposition inclusion | Method opposition inclusion | Opposition damage | Qualifier damage | Pool growth at 50 |
| --- | --- | --- | --- | --- | --- |
| s1 | ${pct(readOwn(damageS1, 'baselineOpposition'))} | ${pct(readOwn(damageS1, 'methodOpposition'))} | ${pct(readOwn(damageS1, 'opposition'))} | ${pct(readOwn(damageS1, 'qualifier'))} | ${num(readOwn(damageS1, 'poolGrowth'))} |
${damageS2 ? `| s2 | ${pct(readOwn(damageS2, 'baselineOpposition'))} | ${pct(readOwn(damageS2, 'methodOpposition'))} | ${pct(readOwn(damageS2, 'opposition'))} | ${pct(readOwn(damageS2, 'qualifier'))} | ${num(readOwn(damageS2, 'poolGrowth'))} |` : ''}

## Ablation of ${best}

One feature is removed at a time. \`no-alias-no-reverse\` is an extra diagnostic for the case where the direct alias path and the sibling path are redundant.

| Ablation | Dev opposition | Scenario D | Holdout opposition | Holdout qualifier | Holdout support | Holdout temporal |
| --- | --- | --- | --- | --- | --- | --- |
${ablationRows.join('\n')}

## Artifact audit

| Artifact | Claims | Edges | Alias slots | Bytes | Build ms | Pack bytes |
| --- | --- | --- | --- | --- | --- | --- |
| s0 | ${num(readOwn(s0Audit, 'claims'))} | ${num(readOwn(s0Audit, 'edges'))} | ${num(readOwn(s0Audit, 'aliasCount'))} | ${num(readOwn(s0Audit, 'bytes'), 0)} | ${num(readOwn(s0Audit, 'latencyMs'))} | ${num(readOwn(s0Audit, 'packBytes'), 0)} |
| s1 | ${num(readOwn(s1Audit, 'claims'))} | ${num(readOwn(s1Audit, 'edges'))} | ${num(readOwn(s1Audit, 'aliasCount'))} | ${num(readOwn(s1Audit, 'bytes'), 0)} | ${num(readOwn(s1Audit, 'latencyMs'))} | ${num(readOwn(s1Audit, 'packBytes'), 0)} |
${s2Audit ? `| s2 | ${num(readOwn(s2Audit, 'claims'))} | ${num(readOwn(s2Audit, 'edges'))} | ${num(readOwn(s2Audit, 'aliasCount'))} | ${num(readOwn(s2Audit, 'bytes'), 0)} | ${num(readOwn(s2Audit, 'latencyMs'))} | ${num(readOwn(s2Audit, 'packBytes'), 0)} |` : ''}

S1 relation totals: ${formatRelTotals(s1Relations)}.
${s2Audit ? `S2 relation totals: ${formatRelTotals(s2Relations)}.` : ''}

Median S1 artifact size is ${ship ? 'small enough to store beside a Knowledge Image' : 'large enough that shipping it beside a Knowledge Image needs a separate budget'}. Median bytes ${escapeCell(s1Median, 'n/a')} against median pack bytes ${escapeCell(s1PackMedian, 'n/a')}. It is not integrated.

## Commitment proof

Instance ${escapeCell(readOwn(proof, 'instance'), 'n/a')}. First root ${escapeCell(readOwn(proof, 'first'), 'n/a')}. Second build ${escapeCell(readOwn(proof, 'second'), 'n/a')}. Reload of the frozen bytes ${escapeCell(readOwn(proof, 'reloaded'), 'n/a')}. Identical: ${readOwn(proof, 'identical') ? 'yes' : 'no'}. Canonical bytes ${escapeCell(readOwn(proof, 'canonicalBytes'), 'n/a')}. V5 state roots were not modified.

Query-time activation was repeated 100 times on the development proof artifact and 100 times on the first holdout artifact. Mismatches: ${mismatches}.

## Existing selector on the discovered pool

This applies the Experiment 1 oracle selector at K=5. It sees benchmark labels, so it is not a retrieval result. Development adversarial B0 pool ${pct(readOwn(selector, 'b0'))}, S1 pool ${pct(readOwn(selector, 's1'))}. Holdout B0 pool ${pct(readOwn(selector, 'holdoutB0'))}, S1 pool ${pct(readOwn(selector, 'holdoutS1'))}.

## Gain

Holdout opposition gain for the candidate: ${fmtPoints(readOwn(decision, 'oppGain'))}. Holdout disconnect gain: ${fmtPoints(readOwn(decision, 'disconnectGain'))}. Development scenario D gain: ${fmtPoints(readOwn(decision, 'devDGain'))}.
`;
}
