const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;
const ERROR_IS_ERROR =
  typeof Error.isError === 'function' ? Error.isError : undefined;

const __KNOLO_ARRAY_IS_ARRAY = Array.isArray;
const __KNOLO_OBJ_GET_PROTO = Object.getPrototypeOf;
const __KNOLO_OBJ_TO_STRING = Object.prototype.toString;
const __KNOLO_HAS_OWN = Object.prototype.hasOwnProperty;
const __KNOLO_DATE_VALUE_OF = Date.prototype.valueOf;
const __KNOLO_MAP_SIZE_GET = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const __KNOLO_SET_SIZE_GET = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const __KNOLO_REGEXP_SOURCE_GET = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const __KNOLO_AB_LEN_GET = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const __KNOLO_DV_LEN_GET = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const __KNOLO_TA_TAG_GET = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const __KNOLO_SAB_LEN_GET =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const __KNOLO_PROMISE_THEN = Promise.prototype.then;
const __KNOLO_WEAK_MAP_HAS = WeakMap.prototype.has;
const __KNOLO_WEAK_SET_HAS = WeakSet.prototype.has;
const __KNOLO_WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const __KNOLO_FINAL_REG_UNREG =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const __KNOLO_BOOL_VAL = Boolean.prototype.valueOf;
const __KNOLO_NUM_VAL = Number.prototype.valueOf;
const __KNOLO_STR_VAL = String.prototype.valueOf;
const __KNOLO_BIGINT_VAL = BigInt.prototype.valueOf;
const __KNOLO_SYM_VAL = Symbol.prototype.valueOf;
const __KNOLO_ERR_IS_ERR =
  typeof Error.isError === 'function' ? Error.isError : undefined;
const __KNOLO_NOOP = () => {};

function __knoloHasExoticBrand(value) {
  if (__KNOLO_ERR_IS_ERR !== undefined) {
    try {
      if (__KNOLO_ERR_IS_ERR(value)) return true;
    } catch {
      return true;
    }
  }
  try {
    if (value instanceof Error) return true;
  } catch {
    return true;
  }
  try {
    __KNOLO_DATE_VALUE_OF.call(value);
    return true;
  } catch {}
  if (__KNOLO_REGEXP_SOURCE_GET !== undefined) {
    try {
      __KNOLO_REGEXP_SOURCE_GET.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_MAP_SIZE_GET !== undefined) {
    try {
      __KNOLO_MAP_SIZE_GET.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_SET_SIZE_GET !== undefined) {
    try {
      __KNOLO_SET_SIZE_GET.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_AB_LEN_GET !== undefined) {
    try {
      __KNOLO_AB_LEN_GET.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_SAB_LEN_GET !== undefined) {
    try {
      __KNOLO_SAB_LEN_GET.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_DV_LEN_GET !== undefined) {
    try {
      __KNOLO_DV_LEN_GET.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_TA_TAG_GET !== undefined) {
    try {
      if (__KNOLO_TA_TAG_GET.call(value) !== undefined) return true;
    } catch {}
  }
  try {
    __KNOLO_PROMISE_THEN.call(value, __KNOLO_NOOP, __KNOLO_NOOP);
    return true;
  } catch {}
  try {
    __KNOLO_WEAK_MAP_HAS.call(value, value);
    return true;
  } catch {}
  try {
    __KNOLO_WEAK_SET_HAS.call(value, value);
    return true;
  } catch {}
  if (__KNOLO_WEAK_REF_DEREF !== undefined) {
    try {
      __KNOLO_WEAK_REF_DEREF.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_FINAL_REG_UNREG !== undefined) {
    try {
      __KNOLO_FINAL_REG_UNREG.call(value, value);
      return true;
    } catch {}
  }
  try {
    __KNOLO_BOOL_VAL.call(value);
    return true;
  } catch {}
  try {
    __KNOLO_NUM_VAL.call(value);
    return true;
  } catch {}
  try {
    __KNOLO_STR_VAL.call(value);
    return true;
  } catch {}
  try {
    __KNOLO_BIGINT_VAL.call(value);
    return true;
  } catch {}
  try {
    __KNOLO_SYM_VAL.call(value);
    return true;
  } catch {}
  try {
    if (__KNOLO_HAS_OWN.call(value, Symbol.toStringTag)) return true;
    if (__KNOLO_OBJ_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  return false;
}

function isPlainRecord(value) {
  if (value === null || typeof value !== 'object') return false;
  let proto;
  try {
    if (__KNOLO_ARRAY_IS_ARRAY(value)) return false;
    proto = __KNOLO_OBJ_GET_PROTO(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) return false;
  return !__knoloHasExoticBrand(value);
}

function ownProp(record, key) {
  return isPlainRecord(record) && REFLECT_APPLY(HAS_OWN, record, [key])
    ? record[key]
    : undefined;
}

function escapeCell(value) {
  return String(value ?? '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\|/g, '\\|');
}

function fmtPoints(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'n/a';
  return `${(value * 100).toFixed(1)} points`;
}

function pct(point) {
  if (!isPlainRecord(point)) return 'n/a';
  const mean = ownProp(point, 'mean');
  const n = ownProp(point, 'n');
  if (
    typeof mean !== 'number' ||
    !Number.isFinite(mean) ||
    typeof n !== 'number' ||
    !Number.isSafeInteger(n) ||
    n <= 0
  ) {
    return 'n/a';
  }
  const ci95 = ownProp(point, 'ci95');
  const ci =
    Array.isArray(ci95) &&
    ci95.length >= 2 &&
    typeof ci95[0] === 'number' &&
    typeof ci95[1] === 'number' &&
    Number.isFinite(ci95[0]) &&
    Number.isFinite(ci95[1])
      ? ` [${(ci95[0] * 100).toFixed(1)}, ${(ci95[1] * 100).toFixed(1)}]`
      : '';
  return `${(mean * 100).toFixed(1)}%${ci} n=${n}`;
}

function num(point, digits = 1) {
  if (!isPlainRecord(point)) return 'n/a';
  const mean = ownProp(point, 'mean');
  const n = ownProp(point, 'n');
  if (
    typeof mean !== 'number' ||
    !Number.isFinite(mean) ||
    typeof n !== 'number' ||
    !Number.isSafeInteger(n) ||
    n <= 0
  ) {
    return 'n/a';
  }
  return `${mean.toFixed(digits)} n=${n}`;
}

function row(summary, split, method) {
  const splitObj = ownProp(summary, split);
  const block = ownProp(splitObj, method);
  if (!isPlainRecord(block)) return '';
  const disconnect =
    split === 'holdout'
      ? pct(ownProp(block, 'disconnect'))
      : pct(ownProp(block, 'scenarioD'));
  return `| ${method} | ${pct(ownProp(block, 'support'))} | ${pct(ownProp(block, 'opposition'))} | ${pct(ownProp(block, 'qualifier'))} | ${pct(ownProp(block, 'temporal'))} | ${disconnect} |`;
}

export function renderReport(summary) {
  if (!isPlainRecord(summary)) {
    throw new TypeError('renderReport requires a plain summary object.');
  }
  const decision = isPlainRecord(ownProp(summary, 'decision'))
    ? summary.decision
    : {};
  const label =
    typeof ownProp(decision, 'label') === 'string'
      ? escapeCell(decision.label)
      : 'INCONCLUSIVE';
  const candidate =
    typeof ownProp(decision, 'candidate') === 'string'
      ? escapeCell(decision.candidate)
      : 's1';
  const s2Status = ownProp(summary, 's2Status') ?? 'NOT_RUN';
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
  const best = escapeCell(ownProp(summary, 'best') ?? 's1');
  const ablations = isPlainRecord(ownProp(summary, 'ablations'))
    ? summary.ablations
    : {};
  const ablationRows = Object.entries(ablations).map(
    ([name, block]) =>
      `| ${escapeCell(name)} | ${pct(ownProp(block, 'developmentOpposition'))} | ${pct(ownProp(block, 'scenarioD'))} | ${pct(ownProp(block, 'holdoutOpposition'))} | ${pct(ownProp(block, 'holdoutQualifier'))} | ${pct(ownProp(block, 'holdoutSupport'))} | ${pct(ownProp(block, 'holdoutTemporal'))} |`
  );
  const audits = isPlainRecord(ownProp(summary, 'audits'))
    ? summary.audits
    : {};
  const s0Audit = isPlainRecord(ownProp(audits, 's0')) ? audits.s0 : {};
  const s1Audit = isPlainRecord(ownProp(audits, 's1')) ? audits.s1 : {};
  const s2Audit = isPlainRecord(ownProp(audits, 's2')) ? audits.s2 : null;
  const s1Median = ownProp(ownProp(s1Audit, 'bytes'), 'median');
  const ship =
    typeof s1Median === 'number' &&
    Number.isFinite(s1Median) &&
    s1Median <= 262144;
  const counts = isPlainRecord(ownProp(summary, 'counts'))
    ? summary.counts
    : {};
  const holdout = isPlainRecord(ownProp(summary, 'holdout'))
    ? summary.holdout
    : {};
  const holdoutS1 = isPlainRecord(ownProp(holdout, 's1')) ? holdout.s1 : {};
  const holdoutS2 = isPlainRecord(ownProp(holdout, 's2')) ? holdout.s2 : null;
  const damage = isPlainRecord(ownProp(summary, 'damage'))
    ? summary.damage
    : {};
  const damageS1 = isPlainRecord(ownProp(damage, 's1')) ? damage.s1 : {};
  const damageS2 = isPlainRecord(ownProp(damage, 's2')) ? damage.s2 : null;
  const selector = isPlainRecord(ownProp(summary, 'selector'))
    ? summary.selector
    : {};
  const model = isPlainRecord(ownProp(summary, 'model')) ? summary.model : null;
  const determinism = isPlainRecord(ownProp(summary, 'determinism'))
    ? summary.determinism
    : {};
  const proof = isPlainRecord(ownProp(summary, 'proof')) ? summary.proof : {};
  const compilerClassification = isPlainRecord(
    ownProp(summary, 'compilerClassification')
  )
    ? summary.compilerClassification
    : {};
  const s1Relations = isPlainRecord(ownProp(s1Audit, 'relations'))
    ? s1Audit.relations
    : {};
  const s2Relations =
    s2Audit && isPlainRecord(ownProp(s2Audit, 'relations'))
      ? s2Audit.relations
      : {};
  return `# KAR Experiment 4 — Committed Evidence Semantics

## Decision

**${label}**

Candidate method: \`${candidate}\`. Holdout gates ${ownProp(decision, 'holdoutPass') ? 'passed' : 'failed'}. Development gates ${ownProp(decision, 'devPass') ? 'passed' : 'failed'}. Damage gate ${ownProp(decision, 'damagePass') ? 'passed' : 'failed'}. Query-time determinism mismatches: ${ownProp(determinism, 'mismatches') ?? 'n/a'}.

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

S1 is a ${ownProp(compilerClassification, 's1') ?? 'n/a'}. S2 is ${ownProp(compilerClassification, 's2') ?? 'n/a'}.

S2 status: ${s2Status}.
${model && ownProp(model, 'model') ? `Provider ${ownProp(model, 'provider') ?? 'n/a'}, model ${ownProp(model, 'model')}, digest ${ownProp(model, 'digest') ?? 'n/a'}, temperature ${ownProp(model, 'temperature') ?? 'n/a'}, prompt ${ownProp(model, 'promptDigest') ?? 'n/a'}, compiler ${ownProp(model, 'compiler') ?? 'n/a'}. Model calls ${ownProp(model, 'calls') ?? 0}, cache hits ${ownProp(model, 'cacheHits') ?? 0}, parse failures ${ownProp(model, 'failures') ?? 0}.` : ''}

Pre-registered gates, unchanged after the run: opposition recall at 50 ≥ 90%, qualifier recall at 50 ≥ 85%, scenario D or holdout disconnection ≥ 75%, support recall drops no more than 5 points, damage at 10 ≤ 10% for unrequested opposition and qualifiers, query-time mismatches = 0. Development and holdout must both clear the recall gates for \`GO_TO_KAR_SPEC\`.

## Development benchmark

Adversarial n=${ownProp(counts, 'adversarial') ?? 0}. Scenario D n=${ownProp(counts, 'scenarioD') ?? 0}. The oracle column is an evaluation ceiling. It is not a retrieval method.

| Method | Support@50 | Opposition@50 | Qualifier@50 | Temporal@50 | Scenario D opposition |
| --- | --- | --- | --- | --- | --- |
${methods
  .map((method) => row(summary, 'development', method))
  .filter(Boolean)
  .join('\n')}

B0 is current lexical retrieval. B1 is lexical retrieval plus MMR. B2 is current claim-graph expansion. B3 is Experiment 3 blind activation. S0 is that same production graph projected into the experimental image. S1 is the deterministic compiler. S2 is the model-assisted compiler when it ran.

## Holdout benchmark

Holdout n=${ownProp(counts, 'holdout') ?? 0}. Disconnect cases n=${ownProp(counts, 'holdoutDisconnect') ?? 0}. Qualifier-required n=${ownProp(counts, 'holdoutQualifier') ?? 0}. Temporal n=${ownProp(counts, 'holdoutTemporal') ?? 0}. Domains: commercial contracts, software policy, and equipment operations. Seed ${ownProp(summary, 'holdoutSeed') ?? 'n/a'}.

| Method | Support@50 | Opposition@50 | Qualifier@50 | Temporal@50 | Disconnect opposition |
| --- | --- | --- | --- | --- | --- |
${methods
  .map((method) => row(summary, 'holdout', method))
  .filter(Boolean)
  .join('\n')}

In-lexicon opposition for S1: ${pct(ownProp(holdoutS1, 'inLexiconOpposition'))}. Stress opposition for S1: ${pct(ownProp(holdoutS1, 'stressOpposition'))}. In-lexicon qualifiers for S1: ${pct(ownProp(holdoutS1, 'inLexiconQualifier'))}. Stress qualifiers for S1: ${pct(ownProp(holdoutS1, 'stressQualifier'))}.
${holdoutS2 ? `In-lexicon opposition for S2: ${pct(ownProp(holdoutS2, 'inLexiconOpposition'))}. Stress opposition for S2: ${pct(ownProp(holdoutS2, 'stressOpposition'))}. In-lexicon qualifiers for S2: ${pct(ownProp(holdoutS2, 'inLexiconQualifier'))}. Stress qualifiers for S2: ${pct(ownProp(holdoutS2, 'stressQualifier'))}.` : ''}

The stress stratum uses paraphrases that are absent from the frozen alias list. It is reported separately and was not removed after the run.

## Negative control

Instances n=${ownProp(counts, 'negative') ?? 0}. Corpus size ${ownProp(counts, 'negativeCorpus') ?? 0}. Damage is method inclusion minus baseline inclusion at depth 10.

| Method | Baseline opposition inclusion | Method opposition inclusion | Opposition damage | Qualifier damage | Pool growth at 50 |
| --- | --- | --- | --- | --- | --- |
| s1 | ${pct(ownProp(damageS1, 'baselineOpposition'))} | ${pct(ownProp(damageS1, 'methodOpposition'))} | ${pct(ownProp(damageS1, 'opposition'))} | ${pct(ownProp(damageS1, 'qualifier'))} | ${num(ownProp(damageS1, 'poolGrowth'))} |
${damageS2 ? `| s2 | ${pct(ownProp(damageS2, 'baselineOpposition'))} | ${pct(ownProp(damageS2, 'methodOpposition'))} | ${pct(ownProp(damageS2, 'opposition'))} | ${pct(ownProp(damageS2, 'qualifier'))} | ${num(ownProp(damageS2, 'poolGrowth'))} |` : ''}

## Ablation of ${best}

One feature is removed at a time. \`no-alias-no-reverse\` is an extra diagnostic for the case where the direct alias path and the sibling path are redundant.

| Ablation | Dev opposition | Scenario D | Holdout opposition | Holdout qualifier | Holdout support | Holdout temporal |
| --- | --- | --- | --- | --- | --- | --- |
${ablationRows.join('\n')}

## Artifact audit

| Artifact | Claims | Edges | Alias slots | Bytes | Build ms | Pack bytes |
| --- | --- | --- | --- | --- | --- | --- |
| s0 | ${num(ownProp(s0Audit, 'claims'))} | ${num(ownProp(s0Audit, 'edges'))} | ${num(ownProp(s0Audit, 'aliasCount'))} | ${num(ownProp(s0Audit, 'bytes'), 0)} | ${num(ownProp(s0Audit, 'latencyMs'))} | ${num(ownProp(s0Audit, 'packBytes'), 0)} |
| s1 | ${num(ownProp(s1Audit, 'claims'))} | ${num(ownProp(s1Audit, 'edges'))} | ${num(ownProp(s1Audit, 'aliasCount'))} | ${num(ownProp(s1Audit, 'bytes'), 0)} | ${num(ownProp(s1Audit, 'latencyMs'))} | ${num(ownProp(s1Audit, 'packBytes'), 0)} |
${s2Audit ? `| s2 | ${num(ownProp(s2Audit, 'claims'))} | ${num(ownProp(s2Audit, 'edges'))} | ${num(ownProp(s2Audit, 'aliasCount'))} | ${num(ownProp(s2Audit, 'bytes'), 0)} | ${num(ownProp(s2Audit, 'latencyMs'))} | ${num(ownProp(s2Audit, 'packBytes'), 0)} |` : ''}

S1 relation totals: ${
    Object.entries(s1Relations)
      .map(([key, value]) => `${escapeCell(key)} ${value}`)
      .join(', ') || 'none'
  }.
${
  s2Audit
    ? `S2 relation totals: ${
        Object.entries(s2Relations)
          .map(([key, value]) => `${escapeCell(key)} ${value}`)
          .join(', ') || 'none'
      }.`
    : ''
}

Median S1 artifact size is ${ship ? 'small enough to store beside a Knowledge Image' : 'large enough that shipping it beside a Knowledge Image needs a separate budget'}. Median bytes ${s1Median ?? 'n/a'} against median pack bytes ${ownProp(ownProp(s1Audit, 'packBytes'), 'median') ?? 'n/a'}. It is not integrated.

## Commitment proof

Instance ${ownProp(proof, 'instance') ?? 'n/a'}. First root ${ownProp(proof, 'first') ?? 'n/a'}. Second build ${ownProp(proof, 'second') ?? 'n/a'}. Reload of the frozen bytes ${ownProp(proof, 'reloaded') ?? 'n/a'}. Identical: ${ownProp(proof, 'identical') ? 'yes' : 'no'}. Canonical bytes ${ownProp(proof, 'canonicalBytes') ?? 'n/a'}. V5 state roots were not modified.

Query-time activation was repeated 100 times on the development proof artifact and 100 times on the first holdout artifact. Mismatches: ${ownProp(determinism, 'mismatches') ?? 'n/a'}.

## Existing selector on the discovered pool

This applies the Experiment 1 oracle selector at K=5. It sees benchmark labels, so it is not a retrieval result. Development adversarial B0 pool ${pct(ownProp(selector, 'b0'))}, S1 pool ${pct(ownProp(selector, 's1'))}. Holdout B0 pool ${pct(ownProp(selector, 'holdoutB0'))}, S1 pool ${pct(ownProp(selector, 'holdoutS1'))}.

## Gain

Holdout opposition gain for the candidate: ${fmtPoints(ownProp(decision, 'oppGain'))}. Holdout disconnect gain: ${fmtPoints(ownProp(decision, 'disconnectGain'))}. Development scenario D gain: ${fmtPoints(ownProp(decision, 'devDGain'))}.
`;
}
