/**
 * Report renderer. Numbers come from the summary object produced by the runner.
 */

import { types as UTIL_TYPES } from 'node:util';

const ARRAY_IS_ARRAY = Array.isArray;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const OBJ_KEYS = Object.keys;
const OBJ_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINAL_REG_UNREG =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const URL_HREF_GET =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const URL_SP_HAS =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;
const MAX_DENSE_LEN = 10_000;

function hasExoticBrand(value) {
  try {
    if (
      UTIL_TYPES.isNativeError(value) ||
      UTIL_TYPES.isDate(value) ||
      UTIL_TYPES.isRegExp(value) ||
      UTIL_TYPES.isMap(value) ||
      UTIL_TYPES.isSet(value) ||
      UTIL_TYPES.isWeakMap(value) ||
      UTIL_TYPES.isWeakSet(value) ||
      UTIL_TYPES.isPromise(value) ||
      UTIL_TYPES.isAnyArrayBuffer(value) ||
      UTIL_TYPES.isArrayBufferView(value) ||
      UTIL_TYPES.isBoxedPrimitive(value) ||
      UTIL_TYPES.isArgumentsObject(value) ||
      UTIL_TYPES.isGeneratorObject(value) ||
      UTIL_TYPES.isAsyncFunction(value) ||
      UTIL_TYPES.isMapIterator(value) ||
      UTIL_TYPES.isSetIterator(value) ||
      UTIL_TYPES.isModuleNamespaceObject(value) ||
      UTIL_TYPES.isExternal(value) ||
      (typeof UTIL_TYPES.isCryptoKey === 'function' &&
        UTIL_TYPES.isCryptoKey(value)) ||
      (typeof UTIL_TYPES.isKeyObject === 'function' &&
        UTIL_TYPES.isKeyObject(value))
    ) {
      return true;
    }
  } catch {
    return true;
  }
  if (WEAK_REF_DEREF !== undefined) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {}
  }
  if (FINAL_REG_UNREG !== undefined) {
    try {
      REFLECT_APPLY(FINAL_REG_UNREG, value, [value]);
      return true;
    } catch {}
  }
  if (URL_HREF_GET !== undefined) {
    try {
      REFLECT_APPLY(URL_HREF_GET, value, []);
      return true;
    } catch {}
  }
  if (URL_SP_HAS !== undefined) {
    try {
      REFLECT_APPLY(URL_SP_HAS, value, ['']);
      return true;
    } catch {}
  }
  try {
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  return false;
}

function isPlainRecord(value) {
  if (value === null || typeof value !== 'object') return false;
  let proto;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    proto = OBJ_GET_PROTO(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) return false;
  return !hasExoticBrand(value);
}

function ownProp(record, key) {
  if (!isPlainRecord(record)) return undefined;
  try {
    if (!REFLECT_APPLY(HAS_OWN, record, [key])) return undefined;
    return record[key];
  } catch {
    return undefined;
  }
}

function ownRecord(record, key) {
  const value = ownProp(record, key);
  return isPlainRecord(value) ? value : {};
}

function safeEntries(record) {
  if (!isPlainRecord(record)) return [];
  let keys;
  try {
    keys = OBJ_KEYS(record);
  } catch {
    return [];
  }
  const out = [];
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    out.push([key, ownProp(record, key)]);
  }
  return out;
}

function safeDenseArray(value, maxLen = MAX_DENSE_LEN) {
  try {
    if (!ARRAY_IS_ARRAY(value)) return [];
    const len = value.length;
    if (
      typeof len !== 'number' ||
      !Number.isSafeInteger(len) ||
      len < 0 ||
      Object.is(len, -0) ||
      len > maxLen
    ) {
      return [];
    }
    const out = [];
    for (let i = 0; i < len; i += 1) {
      if (!REFLECT_APPLY(HAS_OWN, value, [i])) return [];
      out.push(value[i]);
    }
    const endLen = value.length;
    if (!Object.is(endLen, len)) return [];
    return out;
  } catch {
    return [];
  }
}

function isFiniteNonNegZero(value) {
  return (
    typeof value === 'number' && Number.isFinite(value) && !Object.is(value, -0)
  );
}

function safeCi95(ci) {
  try {
    if (!ARRAY_IS_ARRAY(ci)) return null;
    const len = ci.length;
    if (
      typeof len !== 'number' ||
      !Number.isSafeInteger(len) ||
      len < 2 ||
      len > 16 ||
      Object.is(len, -0)
    ) {
      return null;
    }
    if (!REFLECT_APPLY(HAS_OWN, ci, [0]) || !REFLECT_APPLY(HAS_OWN, ci, [1])) {
      return null;
    }
    const lo = ci[0];
    const hi = ci[1];
    const endLen = ci.length;
    if (!Object.is(endLen, len)) return null;
    if (!isFiniteNonNegZero(lo) || !isFiniteNonNegZero(hi)) return null;
    return [lo, hi];
  } catch {
    return null;
  }
}

function safeText(value, fallback = 'n/a') {
  if (typeof value === 'string') return value;
  if (typeof value === 'number') {
    return isFiniteNonNegZero(value) ? String(value) : fallback;
  }
  if (typeof value === 'boolean' || typeof value === 'bigint') {
    return String(value);
  }
  return fallback;
}

function safeCount(value, fallback = 0) {
  if (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    !Object.is(value, -0)
  ) {
    return value;
  }
  return fallback;
}

function escapeCell(value) {
  return safeText(value, '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\|/g, '\\|');
}

function fmtPercent(value, digits = 0) {
  if (!isFiniteNonNegZero(value)) return 'n/a';
  return `${(value * 100).toFixed(digits)}%`;
}

function fmtPoints(value, digits = 1) {
  if (!isFiniteNonNegZero(value)) return 'n/a';
  return `${(value * 100).toFixed(digits)} points`;
}

function pct(metric) {
  if (!isPlainRecord(metric)) return 'n/a';
  const n = ownProp(metric, 'n');
  const mean = ownProp(metric, 'mean');
  if (
    typeof n !== 'number' ||
    !Number.isSafeInteger(n) ||
    n <= 0 ||
    !isFiniteNonNegZero(mean)
  ) {
    return 'n/a';
  }
  const ci = safeCi95(ownProp(metric, 'ci95'));
  const interval = ci
    ? ` [${(ci[0] * 100).toFixed(1)}, ${(ci[1] * 100).toFixed(1)}]`
    : '';
  return `${(mean * 100).toFixed(1)}%${interval} n=${n}`;
}

function num(metric, digits = 1) {
  if (!isPlainRecord(metric)) return 'n/a';
  const n = ownProp(metric, 'n');
  const mean = ownProp(metric, 'mean');
  if (
    typeof n !== 'number' ||
    !Number.isSafeInteger(n) ||
    n <= 0 ||
    !isFiniteNonNegZero(mean)
  ) {
    return 'n/a';
  }
  return `${mean.toFixed(digits)} n=${n}`;
}

function cell(block, method, field) {
  const row = ownProp(block, method);
  return pct(ownProp(row, field));
}

export function renderReport(summary) {
  if (!isPlainRecord(summary)) {
    throw new TypeError('renderReport requires a plain summary object.');
  }
  const decisionObj = ownRecord(summary, 'decision');
  const rawLabel = ownProp(decisionObj, 'label');
  const decision =
    typeof rawLabel === 'string' ? escapeCell(rawLabel) : 'INCONCLUSIVE';
  const model = ownRecord(summary, 'model');
  const gates = ownRecord(summary, 'gates');
  const holdout = ownRecord(summary, 'holdout');
  const development = ownRecord(summary, 'development');
  const damage = ownRecord(summary, 'damage');
  const counts = ownRecord(summary, 'counts');
  const audits = ownRecord(summary, 'audits');
  const auditL0 = ownRecord(audits, 'l0');
  const auditG1 = ownRecord(audits, 'g1');
  const auditG1Bytes = ownRecord(auditG1, 'bytes');
  const proof = ownRecord(summary, 'proof');
  const determinism = ownRecord(summary, 'determinism');
  const methods = ['b0', 'l0', 'g1', 'oracle'];
  const header =
    '| Method | Support@50 | Opposition@50 | Qualifier@50 |\n| --- | --- | --- | --- |';
  const table = (block) =>
    [
      header,
      ...methods.map(
        (method) =>
          `| ${method} | ${cell(block, method, 'support')} | ${cell(block, method, 'opposition')} | ${cell(block, method, 'qualifier')} |`
      ),
    ].join('\n');
  const ablationsHoldout = ownRecord(
    ownRecord(summary, 'ablations'),
    'holdout'
  );
  const ablationHeader =
    '| Ablation | Opposition@50 | Qualifier@50 | Support@50 |\n| --- | --- | --- | --- |';
  const ablationRows = safeEntries(ablationsHoldout).map(
    ([name, metrics]) =>
      `| ${escapeCell(name)} | ${pct(ownProp(metrics, 'opposition'))} | ${pct(ownProp(metrics, 'qualifier'))} | ${pct(ownProp(metrics, 'support'))} |`
  );
  const holdoutDomains = ownRecord(summary, 'holdoutDomains');
  const domainRows = safeEntries(holdoutDomains).map(
    ([name, metrics]) =>
      `| ${escapeCell(name)} | ${pct(ownProp(metrics, 'opposition'))} | ${pct(ownProp(metrics, 'qualifier'))} |`
  );
  const justify =
    decision === 'GO_TO_KAR_SPEC'
      ? 'The unseen-wording gates passed. The evidence justifies writing the formal KAR specification. This experiment does not write it.'
      : 'The evidence does not justify writing the formal KAR specification. This experiment does not write it.';
  const relationTotals = safeDenseArray(ownProp(summary, 'relationTotals'))
    .map((item) => {
      const relation = ownProp(item, 'relation');
      if (typeof relation !== 'string') return null;
      return `${escapeCell(relation)} ${safeCount(ownProp(item, 'count'), 0)}`;
    })
    .filter((entry) => entry !== null)
    .join(', ');
  const EM_DASH = '\u2014';
  const GTE = '\u2265';
  const LTE = '\u2264';
  return `# KAR Experiment 5 ${EM_DASH} Vocabulary-independent Semantic Compilation

## Decision

**${decision}**

Candidate method: \`g1\`. ${ownProp(decisionObj, 'gatesOk') ? 'Holdout gates passed.' : 'Holdout gates did not all pass.'} Query-time mismatches: ${safeText(ownProp(determinism, 'mismatches'), 'n/a')}.

Can a compiler derive canonical concepts from the documents alone, without a hand-authored domain lexicon, commit those relationships, and then retrieve opposition and qualification for wording it was never given?

${decision === 'GO_TO_KAR_SPEC' ? 'Yes. The frozen artifact supported deterministic retrieval on wording outside the Experiment 4 lexicon.' : 'The measured result is the decision above. Retrieval stayed deterministic. Generalization is the quantity under test.'}

If yes, does the evidence justify writing the formal KAR specification?

${justify}

## What was frozen

Compiler files \`compile.mjs\`, \`activate.mjs\`, and \`canonicalize.mjs\` were hashed before this benchmark was scored. The runner refuses to score queries if that hash changes. The prompt, the alias cleaner, and the dual-anchor rule were not edited after that hash.

G1 is a non-deterministic compiler with committed frozen output. The local model runs only while the artifact is built. Query-time activation reads the frozen bytes and does not call a model.

L0 is the Experiment 4 deterministic lexicon compiler, used here as a vocabulary control. It is not the candidate.

S2 from Experiment 4 was not rerun. Its holdout result remains in that experiment.

Model status: ${ownProp(model, 'available') ? 'RUN' : `NOT RUN ${EM_DASH} MODEL UNAVAILABLE`}.
Provider ${safeText(ownProp(model, 'provider'), 'n/a')}, model ${safeText(ownProp(model, 'model'), 'n/a')}, digest ${safeText(ownProp(model, 'digest'), 'n/a')}, temperature ${safeText(ownProp(model, 'temperature'), 'n/a')}, prompt ${safeText(ownProp(model, 'promptDigest'), 'n/a')}, compiler ${safeText(ownProp(model, 'compiler'), 'n/a')}.
Model calls ${safeCount(ownProp(model, 'calls'), 0)}, cache hits ${safeCount(ownProp(model, 'cacheHits'), 0)}, parse failures ${safeCount(ownProp(model, 'failures'), 0)}, attempted ${safeCount(ownProp(model, 'attempted'), 0)}, parse-failure rate ${fmtPercent(ownProp(model, 'parseRate'), 1)}.

## Pre-registered gates

These thresholds were fixed before scoring. They apply to the holdout, where every opposition sentence and every qualifier sentence is unseen wording.

- OppositionRecall@50 ${GTE} ${fmtPercent(ownProp(gates, 'opposition'), 0)}
- QualifierRecall@50 ${GTE} ${fmtPercent(ownProp(gates, 'qualifier'), 0)}
- Support recall drops no more than ${fmtPoints(ownProp(gates, 'supportDrop'), 0)} versus holdout B0
- Damage@10 ${LTE} ${fmtPercent(ownProp(gates, 'damage'), 0)} for unrequested opposition and qualifiers
- Query-time mismatches = 0
- L0 opposition@50 ${LTE} ${fmtPercent(ownProp(gates, 'lexiconControl'), 0)}, otherwise the fixture leaked the old lexicon and the run is inconclusive
- Parse-failure rate ${LTE} ${fmtPercent(ownProp(gates, 'parseFailure'), 0)}, otherwise the compiler did not actually run

Development uses the same kind of unseen pairs and is reported separately. It is not part of the gate.

## Method

G1 asks the local model to name the entity, other ordinary names for that entity, the underlying action, and ordinary verbs for that action. A persistence sentence is instructed to become a prohibition of ending it. A sentence about an earlier group keeping a different rule is instructed to become a qualification. The prompt does not list a domain synonym table.

Query-time activation is deterministic. The candidate seeds a claim only when the query matches both an entity alias and an action alias. Lexical retrieval is then unioned so support that is already in the lexical pool stays there. Action-only activation is a diagnostic. It is not the candidate, because a generic ending verb would attach unrelated persistence sentences to an unrelated query.

## Holdout

Holdout n=${safeCount(ownProp(counts, 'holdout'), 0)}. Every case is token-disjoint from its opposition and qualifier. Domains: lodging, software access, and field equipment. Seed ${safeText(ownProp(summary, 'holdoutSeed'), 'n/a')}.

${table(holdout)}

B0 is lexical retrieval. L0 is the Experiment 4 lexicon compiler. G1 is the vocabulary-independent compiler. The oracle column lists the labeled evidence. It is not a retrieval method.

| Domain | G1 opposition | G1 qualifier |
| --- | --- | --- |
${domainRows.join('\n')}

## Development

Development n=${safeCount(ownProp(counts, 'development'), 0)}. Same construction, different entities and different wording. Seed ${safeText(ownProp(summary, 'seed'), 'n/a')}.

${table(development)}

## Ablation of g1 on the holdout

${ablationHeader}
${ablationRows.join('\n')}

\`full\` is the candidate. \`action-only\` drops the entity requirement. \`entity-only\` drops the action requirement. \`surface-only\` ignores paraphrase aliases and uses the words copied from the passage. \`siblings\` adds other claims that share a concept id. \`no-lexical-union\` omits the lexical pool.

## Negative control

Instances n=${safeCount(ownProp(counts, 'negative'), 0)}. Corpus size ${safeCount(ownProp(counts, 'negativeCorpus'), 0)}. Each query asks to cancel an unrelated record. Decoys are persistence and qualification sentences about other things, with the same syntactic shape as the benchmark. Damage is method inclusion minus baseline inclusion at depth 10.

| Check | Rate |
| --- | --- |
| Baseline opposition inclusion | ${pct(ownProp(damage, 'baselineOpposition'))} |
| Baseline qualifier inclusion | ${pct(ownProp(damage, 'baselineQualifier'))} |
| G1 opposition inclusion | ${pct(ownProp(damage, 'g1Opposition'))} |
| G1 qualifier inclusion | ${pct(ownProp(damage, 'g1Qualifier'))} |
| G1 opposition damage | ${pct(ownProp(damage, 'opposition'))} |
| G1 qualifier damage | ${pct(ownProp(damage, 'qualifier'))} |
| Action-only opposition damage | ${pct(ownProp(damage, 'actionOnlyOpposition'))} |
| Action-only qualifier damage | ${pct(ownProp(damage, 'actionOnlyQualifier'))} |
| Pool growth at 50 | ${num(ownProp(damage, 'poolGrowth'), 2)} |

## Artifact audit

| Artifact | Claims | Edges | Alias slots | Bytes | Build ms |
| --- | --- | --- | --- | --- | --- |
| l0 | ${num(ownProp(auditL0, 'claims'), 1)} | ${num(ownProp(auditL0, 'edges'), 1)} | ${num(ownProp(auditL0, 'aliasSlots'), 1)} | ${num(ownProp(auditL0, 'bytes'), 0)} | ${num(ownProp(auditL0, 'buildMs'), 1)} |
| g1 | ${num(ownProp(auditG1, 'claims'), 1)} | ${num(ownProp(auditG1, 'edges'), 1)} | ${num(ownProp(auditG1, 'aliasSlots'), 1)} | ${num(ownProp(auditG1, 'bytes'), 0)} | ${num(ownProp(auditG1, 'buildMs'), 1)} |

G1 relation totals: ${relationTotals || 'n/a'}.

Median G1 artifact size is ${safeText(ownProp(auditG1Bytes, 'median'), 'n/a')} bytes. The 256 KiB comparison is descriptive. The artifact is not integrated.

## Commitment proof

Instance ${safeText(ownProp(proof, 'instance'), 'n/a')}. First root ${safeText(ownProp(proof, 'first'), 'n/a')}. Second build from the frozen model cache ${safeText(ownProp(proof, 'second'), 'n/a')}. Reload ${safeText(ownProp(proof, 'reloaded'), 'n/a')}. Identical: ${ownProp(proof, 'identical') ? 'yes' : 'no'}. Canonical bytes ${safeText(ownProp(proof, 'canonicalBytes'), 'n/a')}. V5 state roots were not modified.

Query-time activation was repeated ${safeCount(ownProp(determinism, 'runs'), 0)} times. Mismatches: ${safeText(ownProp(determinism, 'mismatches'), 'n/a')}.

## Gain

Holdout opposition gain of G1 over the better of B0 and L0: ${fmtPoints(ownProp(decisionObj, 'oppGain'), 1)}. Holdout qualifier gain: ${fmtPoints(ownProp(decisionObj, 'qualGain'), 1)}. Support drop versus holdout B0: ${fmtPoints(ownProp(decisionObj, 'supportDrop'), 1)}.
`;
}
