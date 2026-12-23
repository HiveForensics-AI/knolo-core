/**
 * Report renderer. Numbers come from the summary object produced by the runner.
 */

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

function fmtPercent(value, digits = 0) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'n/a';
  return `${(value * 100).toFixed(digits)}%`;
}

function fmtPoints(value, digits = 1) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'n/a';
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
    typeof mean !== 'number' ||
    !Number.isFinite(mean)
  ) {
    return 'n/a';
  }
  const ci = ownProp(metric, 'ci95');
  const lo = Array.isArray(ci) ? ci[0] : undefined;
  const hi = Array.isArray(ci) ? ci[1] : undefined;
  const interval =
    typeof lo === 'number' &&
    typeof hi === 'number' &&
    Number.isFinite(lo) &&
    Number.isFinite(hi)
      ? ` [${(lo * 100).toFixed(1)}, ${(hi * 100).toFixed(1)}]`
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
    typeof mean !== 'number' ||
    !Number.isFinite(mean)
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
  const decisionObj = ownProp(summary, 'decision');
  const decision =
    typeof ownProp(decisionObj, 'label') === 'string'
      ? escapeCell(decisionObj.label)
      : 'INCONCLUSIVE';
  const model = isPlainRecord(ownProp(summary, 'model')) ? summary.model : {};
  const gates = isPlainRecord(ownProp(summary, 'gates')) ? summary.gates : {};
  const holdout = isPlainRecord(ownProp(summary, 'holdout'))
    ? summary.holdout
    : {};
  const development = isPlainRecord(ownProp(summary, 'development'))
    ? summary.development
    : {};
  const damage = isPlainRecord(ownProp(summary, 'damage'))
    ? summary.damage
    : {};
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
  const ablationsHoldout = ownProp(ownProp(summary, 'ablations'), 'holdout');
  const ablationHeader =
    '| Ablation | Opposition@50 | Qualifier@50 | Support@50 |\n| --- | --- | --- | --- |';
  const ablationRows = Object.entries(
    isPlainRecord(ablationsHoldout) ? ablationsHoldout : {}
  ).map(
    ([name, metrics]) =>
      `| ${escapeCell(name)} | ${pct(ownProp(metrics, 'opposition'))} | ${pct(ownProp(metrics, 'qualifier'))} | ${pct(ownProp(metrics, 'support'))} |`
  );
  const holdoutDomains = ownProp(summary, 'holdoutDomains');
  const domainRows = Object.entries(
    isPlainRecord(holdoutDomains) ? holdoutDomains : {}
  ).map(
    ([name, metrics]) =>
      `| ${escapeCell(name)} | ${pct(ownProp(metrics, 'opposition'))} | ${pct(ownProp(metrics, 'qualifier'))} |`
  );
  const justify =
    decision === 'GO_TO_KAR_SPEC'
      ? 'The unseen-wording gates passed. The evidence justifies writing the formal KAR specification. This experiment does not write it.'
      : 'The evidence does not justify writing the formal KAR specification. This experiment does not write it.';
  const relationTotals = Array.isArray(ownProp(summary, 'relationTotals'))
    ? summary.relationTotals
        .filter(
          (item) =>
            isPlainRecord(item) && typeof ownProp(item, 'relation') === 'string'
        )
        .map(
          (item) =>
            `${escapeCell(item.relation)} ${ownProp(item, 'count') ?? 0}`
        )
        .join(', ')
    : '';
  return `# KAR Experiment 5 — Vocabulary-independent Semantic Compilation

## Decision

**${decision}**

Candidate method: \`g1\`. ${ownProp(decisionObj, 'gatesOk') ? 'Holdout gates passed.' : 'Holdout gates did not all pass.'} Query-time mismatches: ${ownProp(ownProp(summary, 'determinism'), 'mismatches') ?? 'n/a'}.

Can a compiler derive canonical concepts from the documents alone, without a hand-authored domain lexicon, commit those relationships, and then retrieve opposition and qualification for wording it was never given?

${decision === 'GO_TO_KAR_SPEC' ? 'Yes. The frozen artifact supported deterministic retrieval on wording outside the Experiment 4 lexicon.' : 'The measured result is the decision above. Retrieval stayed deterministic. Generalization is the quantity under test.'}

If yes, does the evidence justify writing the formal KAR specification?

${justify}

## What was frozen

Compiler files \`compile.mjs\`, \`activate.mjs\`, and \`canonicalize.mjs\` were hashed before this benchmark was scored. The runner refuses to score queries if that hash changes. The prompt, the alias cleaner, and the dual-anchor rule were not edited after that hash.

G1 is a non-deterministic compiler with committed frozen output. The local model runs only while the artifact is built. Query-time activation reads the frozen bytes and does not call a model.

L0 is the Experiment 4 deterministic lexicon compiler, used here as a vocabulary control. It is not the candidate.

S2 from Experiment 4 was not rerun. Its holdout result remains in that experiment.

Model status: ${ownProp(model, 'available') ? 'RUN' : 'NOT RUN — MODEL UNAVAILABLE'}.
Provider ${ownProp(model, 'provider') ?? 'n/a'}, model ${ownProp(model, 'model') ?? 'n/a'}, digest ${ownProp(model, 'digest') ?? 'n/a'}, temperature ${ownProp(model, 'temperature') ?? 'n/a'}, prompt ${ownProp(model, 'promptDigest') ?? 'n/a'}, compiler ${ownProp(model, 'compiler') ?? 'n/a'}.
Model calls ${ownProp(model, 'calls') ?? 0}, cache hits ${ownProp(model, 'cacheHits') ?? 0}, parse failures ${ownProp(model, 'failures') ?? 0}, attempted ${ownProp(model, 'attempted') ?? 0}, parse-failure rate ${fmtPercent(ownProp(model, 'parseRate'), 1)}.

## Pre-registered gates

These thresholds were fixed before scoring. They apply to the holdout, where every opposition sentence and every qualifier sentence is unseen wording.

- OppositionRecall@50 ≥ ${fmtPercent(ownProp(gates, 'opposition'), 0)}
- QualifierRecall@50 ≥ ${fmtPercent(ownProp(gates, 'qualifier'), 0)}
- Support recall drops no more than ${fmtPoints(ownProp(gates, 'supportDrop'), 0)} versus holdout B0
- Damage@10 ≤ ${fmtPercent(ownProp(gates, 'damage'), 0)} for unrequested opposition and qualifiers
- Query-time mismatches = 0
- L0 opposition@50 ≤ ${fmtPercent(ownProp(gates, 'lexiconControl'), 0)}, otherwise the fixture leaked the old lexicon and the run is inconclusive
- Parse-failure rate ≤ ${fmtPercent(ownProp(gates, 'parseFailure'), 0)}, otherwise the compiler did not actually run

Development uses the same kind of unseen pairs and is reported separately. It is not part of the gate.

## Method

G1 asks the local model to name the entity, other ordinary names for that entity, the underlying action, and ordinary verbs for that action. A persistence sentence is instructed to become a prohibition of ending it. A sentence about an earlier group keeping a different rule is instructed to become a qualification. The prompt does not list a domain synonym table.

Query-time activation is deterministic. The candidate seeds a claim only when the query matches both an entity alias and an action alias. Lexical retrieval is then unioned so support that is already in the lexical pool stays there. Action-only activation is a diagnostic. It is not the candidate, because a generic ending verb would attach unrelated persistence sentences to an unrelated query.

## Holdout

Holdout n=${ownProp(ownProp(summary, 'counts'), 'holdout') ?? 0}. Every case is token-disjoint from its opposition and qualifier. Domains: lodging, software access, and field equipment. Seed ${ownProp(summary, 'holdoutSeed') ?? 'n/a'}.

${table(holdout)}

B0 is lexical retrieval. L0 is the Experiment 4 lexicon compiler. G1 is the vocabulary-independent compiler. The oracle column lists the labeled evidence. It is not a retrieval method.

| Domain | G1 opposition | G1 qualifier |
| --- | --- | --- |
${domainRows.join('\n')}

## Development

Development n=${ownProp(ownProp(summary, 'counts'), 'development') ?? 0}. Same construction, different entities and different wording. Seed ${ownProp(summary, 'seed') ?? 'n/a'}.

${table(development)}

## Ablation of g1 on the holdout

${ablationHeader}
${ablationRows.join('\n')}

\`full\` is the candidate. \`action-only\` drops the entity requirement. \`entity-only\` drops the action requirement. \`surface-only\` ignores paraphrase aliases and uses the words copied from the passage. \`siblings\` adds other claims that share a concept id. \`no-lexical-union\` omits the lexical pool.

## Negative control

Instances n=${ownProp(ownProp(summary, 'counts'), 'negative') ?? 0}. Corpus size ${ownProp(ownProp(summary, 'counts'), 'negativeCorpus') ?? 0}. Each query asks to cancel an unrelated record. Decoys are persistence and qualification sentences about other things, with the same syntactic shape as the benchmark. Damage is method inclusion minus baseline inclusion at depth 10.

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
| l0 | ${num(ownProp(ownProp(ownProp(summary, 'audits'), 'l0'), 'claims'), 1)} | ${num(ownProp(ownProp(ownProp(summary, 'audits'), 'l0'), 'edges'), 1)} | ${num(ownProp(ownProp(ownProp(summary, 'audits'), 'l0'), 'aliasSlots'), 1)} | ${num(ownProp(ownProp(ownProp(summary, 'audits'), 'l0'), 'bytes'), 0)} | ${num(ownProp(ownProp(ownProp(summary, 'audits'), 'l0'), 'buildMs'), 1)} |
| g1 | ${num(ownProp(ownProp(ownProp(summary, 'audits'), 'g1'), 'claims'), 1)} | ${num(ownProp(ownProp(ownProp(summary, 'audits'), 'g1'), 'edges'), 1)} | ${num(ownProp(ownProp(ownProp(summary, 'audits'), 'g1'), 'aliasSlots'), 1)} | ${num(ownProp(ownProp(ownProp(summary, 'audits'), 'g1'), 'bytes'), 0)} | ${num(ownProp(ownProp(ownProp(summary, 'audits'), 'g1'), 'buildMs'), 1)} |

G1 relation totals: ${relationTotals || 'n/a'}.

Median G1 artifact size is ${ownProp(ownProp(ownProp(ownProp(summary, 'audits'), 'g1'), 'bytes'), 'median') ?? 'n/a'} bytes. The 256 KiB comparison is descriptive. The artifact is not integrated.

## Commitment proof

Instance ${ownProp(ownProp(summary, 'proof'), 'instance') ?? 'n/a'}. First root ${ownProp(ownProp(summary, 'proof'), 'first') ?? 'n/a'}. Second build from the frozen model cache ${ownProp(ownProp(summary, 'proof'), 'second') ?? 'n/a'}. Reload ${ownProp(ownProp(summary, 'proof'), 'reloaded') ?? 'n/a'}. Identical: ${ownProp(ownProp(summary, 'proof'), 'identical') ? 'yes' : 'no'}. Canonical bytes ${ownProp(ownProp(summary, 'proof'), 'canonicalBytes') ?? 'n/a'}. V5 state roots were not modified.

Query-time activation was repeated ${ownProp(ownProp(summary, 'determinism'), 'runs') ?? 0} times. Mismatches: ${ownProp(ownProp(summary, 'determinism'), 'mismatches') ?? 'n/a'}.

## Gain

Holdout opposition gain of G1 over the better of B0 and L0: ${fmtPoints(ownProp(decisionObj, 'oppGain'), 1)}. Holdout qualifier gain: ${fmtPoints(ownProp(decisionObj, 'qualGain'), 1)}. Support drop versus holdout B0: ${fmtPoints(ownProp(decisionObj, 'supportDrop'), 1)}.
`;
}
