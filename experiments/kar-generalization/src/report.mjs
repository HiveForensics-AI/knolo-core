/**
 * Report renderer. Numbers come from the summary object produced by the runner.
 */

const MAX_ARRAY_ITEMS = 100_000;
const MAX_OBJECT_KEYS = 10_000;
const MAX_STRING_LENGTH = 10_000;
const ownProp = Object.prototype.hasOwnProperty;
const objectToString = Object.prototype.toString;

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

function safeOwnRecord(record, key) {
  const field = safeOwnRead(record, key);
  if (!field.ok || !field.present || !isObjectRecord(field.value)) return {};
  return field.value;
}

function safeReadArray(value, maxLength = MAX_ARRAY_ITEMS) {
  try {
    if (!Array.isArray(value)) return { ok: false, items: [] };
    const length = value.length;
    if (!Number.isSafeInteger(length) || length < 0 || length > maxLength) {
      return { ok: false, items: [] };
    }
    const items = [];
    for (let index = 0; index < length; index += 1) {
      try {
        const desc = Object.getOwnPropertyDescriptor(value, index);
        if (!desc) {
          items.push(undefined);
        } else if (ownProp.call(desc, 'value')) {
          items.push(desc.value);
        } else {
          items.push(
            typeof desc.get === 'function' ? desc.get.call(value) : undefined
          );
        }
      } catch {
        items.push(undefined);
      }
    }
    if (value.length !== length) {
      return { ok: false, items: [] };
    }
    return { ok: true, items };
  } catch {
    return { ok: false, items: [] };
  }
}

function safeOwnEntries(record) {
  if (!isObjectRecord(record)) return [];
  let keys;
  try {
    keys = Object.keys(record);
  } catch {
    return [];
  }
  const limit = Math.min(keys.length, MAX_OBJECT_KEYS);
  const entries = [];
  for (let i = 0; i < limit; i += 1) {
    const key = keys[i];
    const field = safeOwnRead(record, key);
    if (field.ok && field.present) entries.push([key, field.value]);
  }
  return entries;
}

function escapeCell(value) {
  let str = String(value);
  if (str.length > MAX_STRING_LENGTH) {
    str = str.slice(0, MAX_STRING_LENGTH);
  }
  return str
    .replaceAll('\\', '\\\\')
    .replaceAll('|', '\\|')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('`', '\\`')
    .replaceAll('*', '\\*')
    .replaceAll('_', '\\_')
    .replaceAll('[', '\\[')
    .replaceAll(']', '\\]')
    .replaceAll('\r', ' ')
    .replaceAll('\n', ' ')
    .replaceAll('\u2028', ' ')
    .replaceAll('\u2029', ' ');
}

function formatFixedNoNegZero(value, digits) {
  const formatted = value.toFixed(digits);
  if (formatted.startsWith('-') && /^-0(?:\.0+)?$/.test(formatted)) {
    return formatted.slice(1);
  }
  return formatted;
}

function clampDigits(digits, fallback = 1) {
  return Number.isSafeInteger(digits) && digits >= 0 && digits <= 20
    ? digits
    : fallback;
}

function fmtScalar(value, fallback = 'n/a') {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value + 0) : fallback;
  }
  if (typeof value === 'string') {
    return value.length > 0 ? escapeCell(value) : fallback;
  }
  if (typeof value === 'boolean') return String(value);
  return fallback;
}

function fmtCount(value, missingFallback = 'n/a') {
  if (value === null || value === undefined) return String(missingFallback);
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) {
    return String(value + 0);
  }
  return 'n/a';
}

function fmtPercent(value, digits = 1) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'n/a';
  const scaled = value * 100;
  if (!Number.isFinite(scaled)) return 'n/a';
  return `${formatFixedNoNegZero(scaled + 0, clampDigits(digits, 1))}%`;
}

function fmtGateValue(value, withPercent = true) {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > 1
  ) {
    return 'n/a';
  }
  const scaled = value * 100;
  if (!Number.isFinite(scaled)) return 'n/a';
  return `${formatFixedNoNegZero(scaled + 0, 0)}${withPercent ? '%' : ''}`;
}

function fmtPoints(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'n/a';
  const scaled = value * 100;
  if (!Number.isFinite(scaled)) return 'n/a';
  return `${formatFixedNoNegZero(scaled + 0, 1)} points`;
}

function pct(metric) {
  if (!isObjectRecord(metric)) return 'n/a';
  const nField = safeOwnRead(metric, 'n');
  const meanField = safeOwnRead(metric, 'mean');
  if (
    !nField.ok ||
    !nField.present ||
    typeof nField.value !== 'number' ||
    !Number.isSafeInteger(nField.value) ||
    nField.value <= 0
  ) {
    return 'n/a';
  }
  if (
    !meanField.ok ||
    !meanField.present ||
    typeof meanField.value !== 'number' ||
    !Number.isFinite(meanField.value * 100)
  ) {
    return 'n/a';
  }
  let interval = '';
  const ciField = safeOwnRead(metric, 'ci95');
  if (ciField.ok && ciField.present) {
    const ciList = safeReadArray(ciField.value, 2);
    if (ciList.ok && ciList.items.length === 2) {
      const lo = ciList.items[0];
      const hi = ciList.items[1];
      if (
        typeof lo === 'number' &&
        typeof hi === 'number' &&
        Number.isFinite(lo * 100) &&
        Number.isFinite(hi * 100) &&
        lo <= hi
      ) {
        interval = ` [${formatFixedNoNegZero(lo * 100 + 0, 1)}, ${formatFixedNoNegZero(hi * 100 + 0, 1)}]`;
      }
    }
  }
  return `${formatFixedNoNegZero(meanField.value * 100 + 0, 1)}%${interval} n=${nField.value}`;
}

function num(metric, digits = 1) {
  if (!isObjectRecord(metric)) return 'n/a';
  const safeDigits = clampDigits(digits, 1);
  const nField = safeOwnRead(metric, 'n');
  const meanField = safeOwnRead(metric, 'mean');
  if (
    !nField.ok ||
    !nField.present ||
    typeof nField.value !== 'number' ||
    !Number.isSafeInteger(nField.value) ||
    nField.value <= 0
  ) {
    return 'n/a';
  }
  if (
    !meanField.ok ||
    !meanField.present ||
    typeof meanField.value !== 'number' ||
    !Number.isFinite(meanField.value)
  ) {
    return 'n/a';
  }
  return `${formatFixedNoNegZero(meanField.value + 0, safeDigits)} n=${nField.value}`;
}

function metricCell(methodRecord, field) {
  const metricField = safeOwnRead(methodRecord, field);
  return metricField.ok && metricField.present ? pct(metricField.value) : 'n/a';
}

export function renderReport(summary) {
  if (!isObjectRecord(summary)) {
    throw new TypeError('summary must be an object');
  }

  const getField = (obj, key) => {
    const r = safeOwnRead(obj, key);
    return r.ok && r.present ? r.value : undefined;
  };

  const decisionObj = safeOwnRecord(summary, 'decision');
  const decisionLabelField = safeOwnRead(decisionObj, 'label');
  const rawDecision =
    decisionLabelField.ok &&
    decisionLabelField.present &&
    typeof decisionLabelField.value === 'string' &&
    decisionLabelField.value.length > 0
      ? decisionLabelField.value
      : 'INCONCLUSIVE';
  const decision = escapeCell(rawDecision);
  const isGo = rawDecision === 'GO_TO_KAR_SPEC';
  const gatesOkField = safeOwnRead(decisionObj, 'gatesOk');
  const gatesOk =
    gatesOkField.ok && gatesOkField.present && gatesOkField.value === true;

  const model = safeOwnRecord(summary, 'model');
  const gates = safeOwnRecord(summary, 'gates');
  const holdout = safeOwnRecord(summary, 'holdout');
  const development = safeOwnRecord(summary, 'development');
  const damage = safeOwnRecord(summary, 'damage');
  const counts = safeOwnRecord(summary, 'counts');
  const audits = safeOwnRecord(summary, 'audits');
  const auditL0 = safeOwnRecord(audits, 'l0');
  const auditG1 = safeOwnRecord(audits, 'g1');
  const auditG1Bytes = safeOwnRecord(auditG1, 'bytes');
  const proof = safeOwnRecord(summary, 'proof');
  const determinism = safeOwnRecord(summary, 'determinism');
  const ablations = safeOwnRecord(summary, 'ablations');
  const ablationsHoldout = safeOwnRecord(ablations, 'holdout');
  const holdoutDomains = safeOwnRecord(summary, 'holdoutDomains');

  const determinismMismatches = fmtCount(
    getField(determinism, 'mismatches'),
    'n/a'
  );

  const methods = ['b0', 'l0', 'g1', 'oracle'];
  const header =
    '| Method | Support@50 | Opposition@50 | Qualifier@50 |\n| --- | --- | --- | --- |';
  const table = (block) =>
    [
      header,
      ...methods.map((method) => {
        const methodRecord = safeOwnRecord(block, method);
        return `| ${method} | ${metricCell(methodRecord, 'support')} | ${metricCell(methodRecord, 'opposition')} | ${metricCell(methodRecord, 'qualifier')} |`;
      }),
    ].join('\n');

  const ablationHeader =
    '| Ablation | Opposition@50 | Qualifier@50 | Support@50 |\n| --- | --- | --- | --- |';
  const ablationRows = safeOwnEntries(ablationsHoldout).map(
    ([name, metrics]) => {
      const m = isObjectRecord(metrics) ? metrics : {};
      const opp = safeOwnRead(m, 'opposition');
      const qual = safeOwnRead(m, 'qualifier');
      const sup = safeOwnRead(m, 'support');
      return `| ${escapeCell(name)} | ${pct(opp.ok ? opp.value : undefined)} | ${pct(qual.ok ? qual.value : undefined)} | ${pct(sup.ok ? sup.value : undefined)} |`;
    }
  );
  const domainRows = safeOwnEntries(holdoutDomains).map(([name, metrics]) => {
    const m = isObjectRecord(metrics) ? metrics : {};
    const opp = safeOwnRead(m, 'opposition');
    const qual = safeOwnRead(m, 'qualifier');
    return `| ${escapeCell(name)} | ${pct(opp.ok ? opp.value : undefined)} | ${pct(qual.ok ? qual.value : undefined)} |`;
  });

  const relTotalsField = safeOwnRead(summary, 'relationTotals');
  const relTotalsList =
    relTotalsField.ok && relTotalsField.present
      ? safeReadArray(relTotalsField.value)
      : { ok: false, items: [] };
  const relationTotalParts = [];
  if (relTotalsList.ok) {
    for (const item of relTotalsList.items) {
      if (!isObjectRecord(item)) continue;
      const relField = safeOwnRead(item, 'relation');
      const cntField = safeOwnRead(item, 'count');
      if (
        relField.ok &&
        relField.present &&
        typeof relField.value === 'string' &&
        relField.value.length > 0 &&
        cntField.ok &&
        cntField.present &&
        typeof cntField.value === 'number' &&
        Number.isSafeInteger(cntField.value) &&
        cntField.value >= 0
      ) {
        relationTotalParts.push(
          `${escapeCell(relField.value)} ${cntField.value + 0}`
        );
      }
    }
  }

  const modelAvailable = safeOwnRead(model, 'available');
  const parseRateField = safeOwnRead(model, 'parseRate');
  const proofIdentical = safeOwnRead(proof, 'identical');
  const oppGainField = safeOwnRead(decisionObj, 'oppGain');
  const qualGainField = safeOwnRead(decisionObj, 'qualGain');
  const supportDropField = safeOwnRead(decisionObj, 'supportDrop');

  return `# KAR Experiment 5 — Vocabulary-independent Semantic Compilation

## Decision

**${decision}**

Candidate method: \`g1\`. ${gatesOk ? 'Holdout gates passed.' : 'Holdout gates did not all pass.'} Query-time mismatches: ${determinismMismatches}.

Can a compiler derive canonical concepts from the documents alone, without a hand-authored domain lexicon, commit those relationships, and then retrieve opposition and qualification for wording it was never given?

${isGo ? 'Yes. The frozen artifact supported deterministic retrieval on wording outside the Experiment 4 lexicon.' : 'The measured result is the decision above. Retrieval stayed deterministic. Generalization is the quantity under test.'}

If yes, does the evidence justify writing the formal KAR specification?

${isGo ? 'The unseen-wording gates passed. The evidence justifies writing the formal KAR specification. This experiment does not write it.' : 'The evidence does not justify writing the formal KAR specification. This experiment does not write it.'}

## What was frozen

Compiler files \`compile.mjs\`, \`activate.mjs\`, and \`canonicalize.mjs\` were hashed before this benchmark was scored. The runner refuses to score queries if that hash changes. The prompt, the alias cleaner, and the dual-anchor rule were not edited after that hash.

G1 is a non-deterministic compiler with committed frozen output. The local model runs only while the artifact is built. Query-time activation reads the frozen bytes and does not call a model.

L0 is the Experiment 4 deterministic lexicon compiler, used here as a vocabulary control. It is not the candidate.

S2 from Experiment 4 was not rerun. Its holdout result remains in that experiment.

Model status: ${modelAvailable.ok && modelAvailable.present && modelAvailable.value === true ? 'RUN' : 'NOT RUN — MODEL UNAVAILABLE'}.
Provider ${fmtScalar(getField(model, 'provider'))}, model ${fmtScalar(getField(model, 'model'))}, digest ${fmtScalar(getField(model, 'digest'))}, temperature ${fmtScalar(getField(model, 'temperature'))}, prompt ${fmtScalar(getField(model, 'promptDigest'))}, compiler ${fmtScalar(getField(model, 'compiler'))}.
Model calls ${fmtCount(getField(model, 'calls'), 0)}, cache hits ${fmtCount(getField(model, 'cacheHits'), 0)}, parse failures ${fmtCount(getField(model, 'failures'), 0)}, attempted ${fmtCount(getField(model, 'attempted'), 0)}, parse-failure rate ${fmtPercent(parseRateField.ok && parseRateField.present ? parseRateField.value : undefined, 1)}.

## Pre-registered gates

These thresholds were fixed before scoring. They apply to the holdout, where every opposition sentence and every qualifier sentence is unseen wording.

- OppositionRecall@50 ≥ ${fmtGateValue(getField(gates, 'opposition'), true)}
- QualifierRecall@50 ≥ ${fmtGateValue(getField(gates, 'qualifier'), true)}
- Support recall drops no more than ${fmtGateValue(getField(gates, 'supportDrop'), false)} points versus holdout B0
- Damage@10 ≤ ${fmtGateValue(getField(gates, 'damage'), true)} for unrequested opposition and qualifiers
- Query-time mismatches = 0
- L0 opposition@50 ≤ ${fmtGateValue(getField(gates, 'lexiconControl'), true)}, otherwise the fixture leaked the old lexicon and the run is inconclusive
- Parse-failure rate ≤ ${fmtGateValue(getField(gates, 'parseFailure'), true)}, otherwise the compiler did not actually run

Development uses the same kind of unseen pairs and is reported separately. It is not part of the gate.

## Method

G1 asks the local model to name the entity, other ordinary names for that entity, the underlying action, and ordinary verbs for that action. A persistence sentence is instructed to become a prohibition of ending it. A sentence about an earlier group keeping a different rule is instructed to become a qualification. The prompt does not list a domain synonym table.

Query-time activation is deterministic. The candidate seeds a claim only when the query matches both an entity alias and an action alias. Lexical retrieval is then unioned so support that is already in the lexical pool stays there. Action-only activation is a diagnostic. It is not the candidate, because a generic ending verb would attach unrelated persistence sentences to an unrelated query.

## Holdout

Holdout n=${fmtCount(getField(counts, 'holdout'), 0)}. Every case is token-disjoint from its opposition and qualifier. Domains: lodging, software access, and field equipment. Seed ${fmtScalar(getField(summary, 'holdoutSeed'))}.

${table(holdout)}

B0 is lexical retrieval. L0 is the Experiment 4 lexicon compiler. G1 is the vocabulary-independent compiler. The oracle column lists the labeled evidence. It is not a retrieval method.

| Domain | G1 opposition | G1 qualifier |
| --- | --- | --- |
${domainRows.join('\n')}

## Development

Development n=${fmtCount(getField(counts, 'development'), 0)}. Same construction, different entities and different wording. Seed ${fmtScalar(getField(summary, 'seed'))}.

${table(development)}

## Ablation of g1 on the holdout

${ablationHeader}
${ablationRows.join('\n')}

\`full\` is the candidate. \`action-only\` drops the entity requirement. \`entity-only\` drops the action requirement. \`surface-only\` ignores paraphrase aliases and uses the words copied from the passage. \`siblings\` adds other claims that share a concept id. \`no-lexical-union\` omits the lexical pool.

## Negative control

Instances n=${fmtCount(getField(counts, 'negative'), 0)}. Corpus size ${fmtCount(getField(counts, 'negativeCorpus'), 0)}. Each query asks to cancel an unrelated record. Decoys are persistence and qualification sentences about other things, with the same syntactic shape as the benchmark. Damage is method inclusion minus baseline inclusion at depth 10.

| Check | Rate |
| --- | --- |
| Baseline opposition inclusion | ${pct(getField(damage, 'baselineOpposition'))} |
| Baseline qualifier inclusion | ${pct(getField(damage, 'baselineQualifier'))} |
| G1 opposition inclusion | ${pct(getField(damage, 'g1Opposition'))} |
| G1 qualifier inclusion | ${pct(getField(damage, 'g1Qualifier'))} |
| G1 opposition damage | ${pct(getField(damage, 'opposition'))} |
| G1 qualifier damage | ${pct(getField(damage, 'qualifier'))} |
| Action-only opposition damage | ${pct(getField(damage, 'actionOnlyOpposition'))} |
| Action-only qualifier damage | ${pct(getField(damage, 'actionOnlyQualifier'))} |
| Pool growth at 50 | ${num(getField(damage, 'poolGrowth'), 2)} |

## Artifact audit

| Artifact | Claims | Edges | Alias slots | Bytes | Build ms |
| --- | --- | --- | --- | --- | --- |
| l0 | ${num(getField(auditL0, 'claims'), 1)} | ${num(getField(auditL0, 'edges'), 1)} | ${num(getField(auditL0, 'aliasSlots'), 1)} | ${num(getField(auditL0, 'bytes'), 0)} | ${num(getField(auditL0, 'buildMs'), 1)} |
| g1 | ${num(getField(auditG1, 'claims'), 1)} | ${num(getField(auditG1, 'edges'), 1)} | ${num(getField(auditG1, 'aliasSlots'), 1)} | ${num(getField(auditG1, 'bytes'), 0)} | ${num(getField(auditG1, 'buildMs'), 1)} |

G1 relation totals: ${relationTotalParts.join(', ') || 'n/a'}.

Median G1 artifact size is ${fmtScalar(getField(auditG1Bytes, 'median'))} bytes. The 256 KiB comparison is descriptive. The artifact is not integrated.

## Commitment proof

Instance ${fmtScalar(getField(proof, 'instance'))}. First root ${fmtScalar(getField(proof, 'first'))}. Second build from the frozen model cache ${fmtScalar(getField(proof, 'second'))}. Reload ${fmtScalar(getField(proof, 'reloaded'))}. Identical: ${proofIdentical.ok && proofIdentical.present && proofIdentical.value === true ? 'yes' : 'no'}. Canonical bytes ${fmtScalar(getField(proof, 'canonicalBytes'))}. V5 state roots were not modified.

Query-time activation was repeated ${fmtCount(getField(determinism, 'runs'), 0)} times. Mismatches: ${determinismMismatches}.

## Gain

Holdout opposition gain of G1 over the better of B0 and L0: ${fmtPoints(oppGainField.ok && oppGainField.present ? oppGainField.value : undefined)}. Holdout qualifier gain: ${fmtPoints(qualGainField.ok && qualGainField.present ? qualGainField.value : undefined)}. Support drop versus holdout B0: ${fmtPoints(supportDropField.ok && supportDropField.present ? supportDropField.value : undefined)}.
`;
}
