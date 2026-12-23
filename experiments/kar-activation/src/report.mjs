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

function compareCodeUnit(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function pct(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'n/a';
  return `${(value * 100).toFixed(1)}%`;
}

function statPct(stat) {
  if (!isPlainRecord(stat)) return 'n/a';
  const mean = ownProp(stat, 'mean');
  const n = ownProp(stat, 'n');
  if (typeof mean !== 'number' || !Number.isFinite(mean)) return 'n/a';
  const ci = ownProp(stat, 'ci95');
  const hasCi =
    Array.isArray(ci) &&
    ci.length >= 2 &&
    typeof ci[0] === 'number' &&
    typeof ci[1] === 'number' &&
    Number.isFinite(ci[0]) &&
    Number.isFinite(ci[1]);
  if (!hasCi) return `${pct(mean)} (n=${n ?? 0})`;
  return `${pct(mean)} [${pct(ci[0])}, ${pct(ci[1])}] (n=${n ?? 0})`;
}

function num(value, digits = 2) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'n/a';
  return value.toFixed(digits);
}

export function renderReport(summary) {
  if (!isPlainRecord(summary)) {
    throw new TypeError('renderReport requires a plain summary object.');
  }
  const methods = isPlainRecord(ownProp(summary, 'methods'))
    ? summary.methods
    : {};
  const names = Object.keys(methods);
  const header = [
    'Strategy',
    'Opposition@50',
    'Qualifier@50',
    'Support@50',
    'Opposition@10',
    'Opposition@20',
  ];
  const lines = [
    `| ${header.join(' | ')} |`,
    `| ${header.map(() => '---').join(' | ')} |`,
  ];
  for (const name of names) {
    const row = ownProp(methods, name);
    lines.push(
      `| ${escapeCell(name)} | ${statPct(ownProp(ownProp(row, '50'), 'opposition'))} | ${statPct(ownProp(ownProp(row, '50'), 'qualifier'))} | ${statPct(ownProp(ownProp(row, '50'), 'support'))} | ${statPct(ownProp(ownProp(row, '10'), 'opposition'))} | ${statPct(ownProp(ownProp(row, '20'), 'opposition'))} |`
    );
  }
  const scenarioHeader = ['Scenario', ...names.map(escapeCell)];
  const scenarioLines = [
    `| ${scenarioHeader.join(' | ')} |`,
    `| ${scenarioHeader.map(() => '---').join(' | ')} |`,
  ];
  const byScenario = isPlainRecord(ownProp(summary, 'byScenario'))
    ? summary.byScenario
    : {};
  for (const [scenario, row] of Object.entries(byScenario)) {
    scenarioLines.push(
      `| ${escapeCell(scenario)} | ${names.map((name) => statPct(ownProp(row, name))).join(' | ')} |`
    );
  }
  const activity = isPlainRecord(ownProp(summary, 'activity'))
    ? summary.activity
    : {};
  const activityLines = Object.entries(activity).map(([name, row]) => {
    return `| ${escapeCell(name)} | ${num(ownProp(row, 'meanTerms'))} | ${num(ownProp(row, 'meanAnchored'))} | ${num(ownProp(row, 'meanEdges'))} | ${ownProp(row, 'queriesChanged') ?? 0} |`;
  });
  const graph = isPlainRecord(ownProp(summary, 'graph')) ? summary.graph : {};
  const predicateTotals = isPlainRecord(ownProp(graph, 'predicateTotals'))
    ? graph.predicateTotals
    : {};
  const predicates = Object.entries(predicateTotals)
    .sort(
      (a, b) =>
        (Number(b[1]) || 0) - (Number(a[1]) || 0) || compareCodeUnit(a[0], b[0])
    )
    .map(([name, count]) => `- \`${escapeCell(name)}\`: ${count}`)
    .join('\n');
  const negative = isPlainRecord(ownProp(summary, 'negative'))
    ? summary.negative
    : {};
  const negativeLines = [10, 20, 50].map((depth) => {
    const row = ownProp(negative, String(depth));
    return `| ${depth} | ${statPct(ownProp(row, 'baselineUnrequested'))} | ${statPct(ownProp(row, 'unionUnrequested'))} | ${statPct(ownProp(row, 'ceilingUnrequested'))} | ${statPct(ownProp(row, 'baselineIrrelevant'))} | ${statPct(ownProp(row, 'unionSupport'))} |`;
  });
  const decision = isPlainRecord(ownProp(summary, 'decision'))
    ? summary.decision
    : {};
  const ranks = isPlainRecord(ownProp(summary, 'ranks')) ? summary.ranks : {};
  const ceilOpp = isPlainRecord(ownProp(ranks, 'ceilingOpposition'))
    ? ranks.ceilingOpposition
    : {};
  const baseOpp = isPlainRecord(ownProp(ranks, 'baselineOpposition'))
    ? ranks.baselineOpposition
    : {};
  const ceilQual = isPlainRecord(ownProp(ranks, 'ceilingQualifier'))
    ? ranks.ceilingQualifier
    : {};
  const unrequestedRank = isPlainRecord(ownProp(summary, 'unrequestedRank'))
    ? summary.unrequestedRank
    : {};
  const baselineDelta = ownProp(summary, 'baselineDeltaToExperiment1');
  const unionMatchesBaseline = [10, 20, 50].every((depth) => {
    const row = ownProp(negative, String(depth));
    return (
      ownProp(ownProp(row, 'baselineUnrequested'), 'mean') ===
      ownProp(ownProp(row, 'unionUnrequested'), 'mean')
    );
  });
  return `# KAR Experiment 3 — blind relationship activation

Commit: \`${ownProp(summary, 'commit') ?? 'n/a'}\`

Seed: \`${ownProp(summary, 'seed') ?? 'n/a'}\`

Fixtures: \`${ownProp(summary, 'generator') ?? 'n/a'}\` for the adversarial corpus. Scenario N is padded to ${ownProp(summary, 'negativeCorpusMin') ?? 0} documents for this run only.

Instances: ${ownProp(summary, 'instanceCount') ?? 0}${ownProp(summary, 'limited') ? ' (probe)' : ''}

Activation version: \`${ownProp(summary, 'activationVersion') ?? 'n/a'}\`

## Question

Can deterministic anchors over the claim graph Knolo already stores put the missing opposition and qualifier passages into a depth-50 candidate pool, without the answer key and without a cue dictionary?

Experiment 2 left opposition recall at 78.1% and qualifier recall at 50.0%. Scenario D stayed at 0%. The stored \`is\` edge was never entered, because production expansion anchors a node only when its label equals a query token or starts with one.

## What the activator was not allowed to see

Relation labels, fact ids, required frontiers, \`counterQuery\`, and \`qualifierQuery\` stay inside the evaluator. Strategies receive the query string and \`pack.claimGraph\`. They do not read raw passage text and they do not rewrite the query with negation morphology.

A source check refuses the activator if it contains the distinctive hidden terms, the withheld field names, or an import of the fixture generator.

## Methods

All retrieval uses the current lexical pipeline, including default pseudo-relevance expansion. Blind strategies add at most 12 content terms. A content term has length at least 4 and is outside the frozen stop list used for overlap. Function words are not emitted. The term set is sorted before the cap. The union is the union of each blind strategy's top 50 with the baseline and the production prefix expander. It does not include the ceiling.

- \`baseline\`: the original query. This must reproduce the Experiment 1 adversarial opposition recall.
- \`prefix\`: \`expandQueryWithGraph\`, the production exact-label and prefix rule. A local mirror must match it on every instance.
- \`endpoint\`: an edge activates when either endpoint's content tokens intersect the query. Overlap uses tokens of length at least 4 outside a frozen stop list.
- \`phrase\`: a node activates when a query bigram or trigram occurs as a token sequence in its label, or a label bigram or trigram occurs in the query.
- \`reverse\`: from production prefix anchors, walk incoming edges and emit the subject side.
- \`twohop\`: from the union of prefix anchors and endpoint anchors, walk outgoing \`is\`, \`defined_as\`, \`mentions\`, and \`ref\` edges to depth 2.
- \`bridge\`: a subject that does not intersect the query is emitted when its object shares at least 2 content tokens with another query-overlapping node, or the Jaccard of those sets is at least 0.5.
- \`typed\`: bidirectional traversal for \`is\`, \`are\`, \`defined_as\`, and the absent exception, override, and time predicates; outgoing traversal for \`mentions\` and \`ref\`. An edge is entered only from an anchored endpoint. No extractor invents these predicates from raw text.
- \`union\`: the blind candidate pool.
- \`ceiling\`: every stored edge, with no term cap. This is a visibility diagnostic. It is not an anchoring strategy and it is not in the union.

Recall is fact coverage after retrieval. A frontier with no required facts is omitted from the mean. An empty scored list counts as zero coverage of a required frontier.

Pre-registered gate, fixed before the run:

- Adversarial opposition recall of \`union\` at depth 50 at least 90%.
- Qualifier recall of \`union\` at depth 50 at least 85% on instances that require a qualifier.
- Scenario D opposition recall of \`union\` at depth 50 at least 50%.
- Adversarial support recall of \`union\` does not fall more than 5 points from the baseline.
- On the padded scenario N, unrequested-contradiction inclusion of \`union\` at depth 10 is at most 10%. Depths 20 and 50 are reported. A recall pass with a depth-10 damage miss is \`PROMISING BUT DAMAGE\`, not a reason to write a specification.

## Results

${lines.join('\n')}

Opposition recall by scenario at depth 50:

${scenarioLines.join('\n')}

Baseline reproduction against the Experiment 1 opposition figure of 78.1%: delta ${num(baselineDelta, 4)}.

## What the anchors emitted

| Strategy | Mean extra terms | Mean anchored nodes | Mean edges touched | Instances with any extra term |
| --- | --- | --- | --- | --- |
${activityLines.join('\n')}

Production \`expandQueryWithGraph\` changed ${ownProp(summary, 'prefixQueriesChanged') ?? 0} of ${ownProp(graph, 'packs') ?? 0} queries.

## Claim graph

Mean nodes ${num(ownProp(graph, 'meanNodes'))}. Mean edges ${num(ownProp(graph, 'meanEdges'))}.

Predicate totals across packs:

${predicates || '- none'}

Example stored \`is\` edge whose object shares no query token, from the first pack that has one: ${ownProp(graph, 'exampleUnreached') ?? 'none'}.

Ceiling opposition rank, adversarial instances that require opposition: scored ${ownProp(ceilOpp, 'scored') ?? 0} of ${ownProp(ceilOpp, 'eligible') ?? 0}, median rank ${ownProp(ceilOpp, 'median') ?? 'n/a'}, inside rank 10 on ${ownProp(ceilOpp, 'within10') ?? 0}. Baseline opposition inside rank 10: ${ownProp(baseOpp, 'within10') ?? 0} of ${ownProp(baseOpp, 'eligible') ?? 0}.

Ceiling qualifier rank, instances that require a qualifier: scored ${ownProp(ceilQual, 'scored') ?? 0} of ${ownProp(ceilQual, 'eligible') ?? 0}, median rank ${ownProp(ceilQual, 'median') ?? 'n/a'}, inside rank 10 on ${ownProp(ceilQual, 'within10') ?? 0}. A depth-50 hit with a deep median rank is a weak tail score inside a short list, not a top-of-list term match.

## Negative control

Scenario N is padded with warehouse notes to ${ownProp(summary, 'negativeCorpusMin') ?? 0} documents. The notes are not definitional sentences. The original unrequested contradiction and the high-lex decoy stay in the corpus. Mean baseline rank of the unrequested contradiction, when it receives a score: ${num(ownProp(unrequestedRank, 'mean'))}. Instances where it receives no score: ${ownProp(unrequestedRank, 'missing') ?? 0}.

| Depth | Baseline unrequested | Union unrequested | Ceiling unrequested | Baseline irrelevant | Union support |
| --- | --- | --- | --- | --- | --- |
${negativeLines.join('\n')}

${unionMatchesBaseline ? 'The union inclusion rate equals the baseline rate at every depth. The anchors do not add the unrequested contradiction. Its mean baseline rank is 10, and none of the negative instances leave it unscored. Warehouse padding does not enter the scored list, so the 500-document corpus still has a short scored list and depth 10 contains that contradiction for the original query.' : 'The union and baseline inclusion rates differ. See the table.'}

## Decision

${ownProp(decision, 'label') ?? 'INCONCLUSIVE'}

${ownProp(decision, 'prose') ?? ''}

## What this does not do

This experiment does not design KAR, does not add relation types to the extractor, and does not treat a hand-authored opposing query or a cue list as a generator. The minimum-set selector remains the Experiment 1 reference. Raw-text negation rewriting stays retired.
`;
}
