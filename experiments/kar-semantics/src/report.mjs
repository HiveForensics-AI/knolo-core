import { types } from 'node:util';

const MAX_ENTRIES = 10_000;
const hasOwnProp = Object.prototype.hasOwnProperty;

function compareCodeUnits(left, right) {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

function isPlainObjectLike(value) {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (
      Array.isArray(value) ||
      ArrayBuffer.isView(value) ||
      types.isBoxedPrimitive(value)
    ) {
      return false;
    }
    hasOwnProp.call(value, '__probe__');
    return true;
  } catch {
    return false;
  }
}

function assertSummaryObject(value) {
  if (!isPlainObjectLike(value)) {
    throw new TypeError('summary must be a non-null non-revoked object');
  }
}

function readOwn(target, key) {
  if (target === null || typeof target !== 'object') return undefined;
  try {
    if (!hasOwnProp.call(target, key)) return undefined;
    return target[key];
  } catch {
    return undefined;
  }
}

function readOwnObject(target, key) {
  const value = readOwn(target, key);
  return isPlainObjectLike(value) ? value : null;
}

function ownEntries(target, { sortKeys = false } = {}) {
  if (!isPlainObjectLike(target)) return [];
  let keys;
  try {
    keys = Object.keys(target);
  } catch {
    return [];
  }
  if (keys.length > MAX_ENTRIES) {
    throw new RangeError(
      `object entry count ${keys.length} exceeds maximum ${MAX_ENTRIES}`
    );
  }
  if (sortKeys) keys.sort(compareCodeUnits);
  const out = [];
  for (const key of keys) {
    out.push([key, readOwn(target, key)]);
  }
  return out;
}

function formatFixed(value, digits) {
  const rounded = value.toFixed(digits);
  return /^-(?:0(?:\.0+)?)$/.test(rounded) ? rounded.slice(1) : rounded;
}

function formatScalar(value, fallback = 'n/a') {
  if (typeof value === 'string') return value;
  if (typeof value === 'number')
    return Number.isFinite(value) ? String(value) : fallback;
  if (typeof value === 'boolean') return String(value);
  return fallback;
}

function sanitizeCell(value) {
  return String(value)
    .replace(/\|/g, '\\|')
    .replace(/[\r\n]+/g, ' ');
}

function readCi95(point) {
  const ci95 = readOwn(point, 'ci95');
  if (ci95 === null || typeof ci95 !== 'object') return null;
  let isArr;
  let len;
  try {
    isArr = Array.isArray(ci95);
    len = isArr ? ci95.length : 0;
  } catch {
    return null;
  }
  if (!isArr || !Number.isSafeInteger(len) || len < 2) return null;
  const lo = readOwn(ci95, 0);
  const hi = readOwn(ci95, 1);
  if (
    typeof lo !== 'number' ||
    !Number.isFinite(lo) ||
    typeof hi !== 'number' ||
    !Number.isFinite(hi)
  ) {
    return null;
  }
  return [lo, hi];
}

function pct(point) {
  if (!isPlainObjectLike(point)) return 'n/a';
  const mean = readOwn(point, 'mean');
  if (typeof mean !== 'number' || !Number.isFinite(mean)) return 'n/a';
  const scaledMean = mean * 100;
  if (!Number.isFinite(scaledMean)) return 'n/a';
  const ciBounds = readCi95(point);
  const ci =
    ciBounds &&
    Number.isFinite(ciBounds[0] * 100) &&
    Number.isFinite(ciBounds[1] * 100)
      ? ` [${formatFixed(ciBounds[0] * 100, 1)}, ${formatFixed(ciBounds[1] * 100, 1)}]`
      : '';
  const n = readOwn(point, 'n');
  const nStr = typeof n === 'number' && Number.isFinite(n) ? String(n) : 'n/a';
  return `${formatFixed(scaledMean, 1)}%${ci} n=${nStr}`;
}

function num(point, digits = 1) {
  if (!isPlainObjectLike(point)) return 'n/a';
  const mean = readOwn(point, 'mean');
  if (typeof mean !== 'number' || !Number.isFinite(mean)) return 'n/a';
  const n = readOwn(point, 'n');
  const nStr = typeof n === 'number' && Number.isFinite(n) ? String(n) : 'n/a';
  return `${formatFixed(mean, digits)} n=${nStr}`;
}

function gainPoints(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'n/a';
  const scaled = value * 100;
  if (!Number.isFinite(scaled)) return 'n/a';
  return `${formatFixed(scaled, 1)} points`;
}

function formatRelations(audit) {
  const relations = readOwnObject(audit, 'relations');
  const parts = ownEntries(relations, { sortKeys: true }).map(
    ([key, value]) => `${sanitizeCell(key)} ${formatScalar(value)}`
  );
  return parts.join(', ') || 'none';
}

function row(summary, split, method) {
  const splitObj = readOwnObject(summary, split);
  if (!splitObj) return '';
  const block = readOwnObject(splitObj, method);
  if (!block) return '';
  const disconnect =
    split === 'holdout'
      ? pct(readOwn(block, 'disconnect'))
      : pct(readOwn(block, 'scenarioD'));
  return `| ${sanitizeCell(method)} | ${pct(readOwn(block, 'support'))} | ${pct(readOwn(block, 'opposition'))} | ${pct(readOwn(block, 'qualifier'))} | ${pct(readOwn(block, 'temporal'))} | ${disconnect} |`;
}

export function renderReport(summary) {
  assertSummaryObject(summary);
  const decision = readOwnObject(summary, 'decision');
  const decisionLabel = formatScalar(readOwn(decision, 'label'), 'UNKNOWN');
  const decisionCandidate = formatScalar(readOwn(decision, 'candidate'));
  const s2Status = formatScalar(readOwn(summary, 's2Status'));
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
  const best = formatScalar(readOwn(summary, 'best'));
  const ablations = readOwnObject(summary, 'ablations');
  const ablationRows = ownEntries(ablations).map(
    ([name, block]) =>
      `| ${sanitizeCell(name)} | ${pct(readOwn(block, 'developmentOpposition'))} | ${pct(readOwn(block, 'scenarioD'))} | ${pct(readOwn(block, 'holdoutOpposition'))} | ${pct(readOwn(block, 'holdoutQualifier'))} | ${pct(readOwn(block, 'holdoutSupport'))} | ${pct(readOwn(block, 'holdoutTemporal'))} |`
  );
  const audits = readOwnObject(summary, 'audits');
  const s0Audit = readOwnObject(audits, 's0');
  const s1Audit = readOwnObject(audits, 's1');
  const s2Audit = readOwnObject(audits, 's2');
  const s1Bytes = readOwnObject(s1Audit, 'bytes');
  const s1PackBytes = readOwnObject(s1Audit, 'packBytes');
  const s1MedianBytes = readOwn(s1Bytes, 'median');
  const s1MedianPackBytes = readOwn(s1PackBytes, 'median');
  const ship =
    typeof s1MedianBytes === 'number' &&
    Number.isFinite(s1MedianBytes) &&
    s1MedianBytes <= 262144;
  const compilerClassification = readOwnObject(
    summary,
    'compilerClassification'
  );
  const model = readOwnObject(summary, 'model');
  const modelName = readOwn(model, 'model');
  const counts = readOwnObject(summary, 'counts');
  const holdout = readOwnObject(summary, 'holdout');
  const holdoutS1 = readOwnObject(holdout, 's1');
  const holdoutS2 = readOwnObject(holdout, 's2');
  const damage = readOwnObject(summary, 'damage');
  const damageS1 = readOwnObject(damage, 's1');
  const damageS2 = readOwnObject(damage, 's2');
  const proof = readOwnObject(summary, 'proof');
  const determinism = readOwnObject(summary, 'determinism');
  const selector = readOwnObject(summary, 'selector');

  return `# KAR Experiment 4 — Committed Evidence Semantics

## Decision

**${decisionLabel}**

Candidate method: \`${decisionCandidate}\`. Holdout gates ${readOwn(decision, 'holdoutPass') ? 'passed' : 'failed'}. Development gates ${readOwn(decision, 'devPass') ? 'passed' : 'failed'}. Damage gate ${readOwn(decision, 'damagePass') ? 'passed' : 'failed'}. Query-time determinism mismatches: ${formatScalar(readOwn(determinism, 'mismatches'))}.

Can Knolo move semantic interpretation to Knowledge Image construction, commit the resulting evidence relationships, and then perform deterministic opposition and qualification discovery at query time?

${
  decisionLabel === 'CURRENT_KAR_DIRECTION_NO_GO'
    ? 'On this benchmark, committed semantic compilation did not materially improve discovery of the disconnected evidence.'
    : 'The frozen semantic artifact supports deterministic query-time frontier retrieval, and the measured gain comes from relationships committed before the query is seen.'
}

If yes, does the evidence now justify writing the formal KAR mathematical specification?

${
  decisionLabel === 'GO_TO_KAR_SPEC'
    ? 'The holdout gates, the semantic-disconnection cases, the damage bound, and query-time determinism all passed. That is enough evidence to write the specification later. This experiment does not write it.'
    : 'The evidence does not justify writing the formal KAR specification in this state. This experiment does not write it.'
}

## What was frozen

Compiler files \`lexicon.mjs\`, \`compile.mjs\`, \`activate.mjs\`, \`canonicalize.mjs\`, and \`s2.mjs\` were hashed before holdout scoring. The runner refuses to score queries if that hash changes. The hash was refreshed before the official run so a dropped local-model connection is retried and generation length is capped. The prompt text, the lexicon, and the relation rules were not changed.

S1 is a ${formatScalar(readOwn(compilerClassification, 's1'))}. S2 is ${formatScalar(readOwn(compilerClassification, 's2'))}.

S2 status: ${s2Status}.
${typeof modelName === 'string' && modelName.length > 0 ? `Provider ${formatScalar(readOwn(model, 'provider'))}, model ${modelName}, digest ${formatScalar(readOwn(model, 'digest'))}, temperature ${formatScalar(readOwn(model, 'temperature'))}, prompt ${formatScalar(readOwn(model, 'promptDigest'))}, compiler ${formatScalar(readOwn(model, 'compiler'))}. Model calls ${formatScalar(readOwn(model, 'calls'))}, cache hits ${formatScalar(readOwn(model, 'cacheHits'))}, parse failures ${formatScalar(readOwn(model, 'failures'))}.` : ''}

Pre-registered gates, unchanged after the run: opposition recall at 50 ≥ 90%, qualifier recall at 50 ≥ 85%, scenario D or holdout disconnection ≥ 75%, support recall drops no more than 5 points, damage at 10 ≤ 10% for unrequested opposition and qualifiers, query-time mismatches = 0. Development and holdout must both clear the recall gates for \`GO_TO_KAR_SPEC\`.

## Development benchmark

Adversarial n=${formatScalar(readOwn(counts, 'adversarial'))}. Scenario D n=${formatScalar(readOwn(counts, 'scenarioD'))}. The oracle column is an evaluation ceiling. It is not a retrieval method.

| Method | Support@50 | Opposition@50 | Qualifier@50 | Temporal@50 | Scenario D opposition |
| --- | --- | --- | --- | --- | --- |
${methods
  .map((method) => row(summary, 'development', method))
  .filter(Boolean)
  .join('\n')}

B0 is current lexical retrieval. B1 is lexical retrieval plus MMR. B2 is current claim-graph expansion. B3 is Experiment 3 blind activation. S0 is that same production graph projected into the experimental image. S1 is the deterministic compiler. S2 is the model-assisted compiler when it ran.

## Holdout benchmark

Holdout n=${formatScalar(readOwn(counts, 'holdout'))}. Disconnect cases n=${formatScalar(readOwn(counts, 'holdoutDisconnect'))}. Qualifier-required n=${formatScalar(readOwn(counts, 'holdoutQualifier'))}. Temporal n=${formatScalar(readOwn(counts, 'holdoutTemporal'))}. Domains: commercial contracts, software policy, and equipment operations. Seed ${formatScalar(readOwn(summary, 'holdoutSeed'))}.

| Method | Support@50 | Opposition@50 | Qualifier@50 | Temporal@50 | Disconnect opposition |
| --- | --- | --- | --- | --- | --- |
${methods
  .map((method) => row(summary, 'holdout', method))
  .filter(Boolean)
  .join('\n')}

In-lexicon opposition for S1: ${pct(readOwn(holdoutS1, 'inLexiconOpposition'))}. Stress opposition for S1: ${pct(readOwn(holdoutS1, 'stressOpposition'))}. In-lexicon qualifiers for S1: ${pct(readOwn(holdoutS1, 'inLexiconQualifier'))}. Stress qualifiers for S1: ${pct(readOwn(holdoutS1, 'stressQualifier'))}.
${holdoutS2 ? `In-lexicon opposition for S2: ${pct(readOwn(holdoutS2, 'inLexiconOpposition'))}. Stress opposition for S2: ${pct(readOwn(holdoutS2, 'stressOpposition'))}. In-lexicon qualifiers for S2: ${pct(readOwn(holdoutS2, 'inLexiconQualifier'))}. Stress qualifiers for S2: ${pct(readOwn(holdoutS2, 'stressQualifier'))}.` : ''}

The stress stratum uses paraphrases that are absent from the frozen alias list. It is reported separately and was not removed after the run.

## Negative control

Instances n=${formatScalar(readOwn(counts, 'negative'))}. Corpus size ${formatScalar(readOwn(counts, 'negativeCorpus'))}. Damage is method inclusion minus baseline inclusion at depth 10.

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
| s1 | ${num(readOwn(s1Audit, 'claims'))} | ${num(readOwn(s1Audit, 'edges'))} | ${num(readOwn(s1Audit, 'aliasCount'))} | ${num(s1Bytes, 0)} | ${num(readOwn(s1Audit, 'latencyMs'))} | ${num(s1PackBytes, 0)} |
${s2Audit ? `| s2 | ${num(readOwn(s2Audit, 'claims'))} | ${num(readOwn(s2Audit, 'edges'))} | ${num(readOwn(s2Audit, 'aliasCount'))} | ${num(readOwn(s2Audit, 'bytes'), 0)} | ${num(readOwn(s2Audit, 'latencyMs'))} | ${num(readOwn(s2Audit, 'packBytes'), 0)} |` : ''}

S1 relation totals: ${formatRelations(s1Audit)}.
${s2Audit ? `S2 relation totals: ${formatRelations(s2Audit)}.` : ''}

Median S1 artifact size is ${ship ? 'small enough to store beside a Knowledge Image' : 'large enough that shipping it beside a Knowledge Image needs a separate budget'}. Median bytes ${formatScalar(s1MedianBytes)} against median pack bytes ${formatScalar(s1MedianPackBytes)}. It is not integrated.

## Commitment proof

Instance ${formatScalar(readOwn(proof, 'instance'))}. First root ${formatScalar(readOwn(proof, 'first'))}. Second build ${formatScalar(readOwn(proof, 'second'))}. Reload of the frozen bytes ${formatScalar(readOwn(proof, 'reloaded'))}. Identical: ${readOwn(proof, 'identical') ? 'yes' : 'no'}. Canonical bytes ${formatScalar(readOwn(proof, 'canonicalBytes'))}. V5 state roots were not modified.

Query-time activation was repeated 100 times on the development proof artifact and 100 times on the first holdout artifact. Mismatches: ${formatScalar(readOwn(determinism, 'mismatches'))}.

## Existing selector on the discovered pool

This applies the Experiment 1 oracle selector at K=5. It sees benchmark labels, so it is not a retrieval result. Development adversarial B0 pool ${pct(readOwn(selector, 'b0'))}, S1 pool ${pct(readOwn(selector, 's1'))}. Holdout B0 pool ${pct(readOwn(selector, 'holdoutB0'))}, S1 pool ${pct(readOwn(selector, 'holdoutS1'))}.

## Gain

Holdout opposition gain for the candidate: ${gainPoints(readOwn(decision, 'oppGain'))}. Holdout disconnect gain: ${gainPoints(readOwn(decision, 'disconnectGain'))}. Development scenario D gain: ${gainPoints(readOwn(decision, 'devDGain'))}.
`;
}
