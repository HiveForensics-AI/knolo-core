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

function fmtNum(value, digits = 1) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'n/a';
  return value.toFixed(digits);
}

function reading(summary) {
  const byScenario = isPlainRecord(ownProp(summary, 'byScenario'))
    ? summary.byScenario
    : {};
  const methods = isPlainRecord(ownProp(summary, 'methods'))
    ? summary.methods
    : {};
  const graph = isPlainRecord(ownProp(summary, 'graph')) ? summary.graph : {};
  const rows = Object.entries(byScenario).filter(
    ([scenario]) => scenario !== 'N'
  );
  const moved = rows.filter(
    ([, row]) =>
      ownProp(ownProp(row, 'baseline'), 'mean') !==
      ownProp(ownProp(row, 'union'), 'mean')
  );
  const movedText = moved.length
    ? moved
        .map(
          ([scenario, row]) =>
            `${escapeCell(scenario)} from ${pct(ownProp(ownProp(row, 'baseline'), 'mean'))} to ${pct(ownProp(ownProp(row, 'union'), 'mean'))}`
        )
        .join('; ')
    : 'no adversarial scenario';
  const unchanged = rows
    .filter(
      ([, row]) =>
        ownProp(ownProp(row, 'baseline'), 'mean') ===
        ownProp(ownProp(row, 'union'), 'mean')
    )
    .map(([scenario]) => escapeCell(scenario));
  const b = ownProp(byScenario, 'B');
  const d = ownProp(byScenario, 'D');
  const h = ownProp(byScenario, 'H');
  const bRaised = ['morphology', 'cues', 'cue-harvest', 'union'].every(
    (name) =>
      ownProp(ownProp(b, name), 'mean') === ownProp(ownProp(b, 'union'), 'mean')
  );
  const graphSame = rows.every(
    ([, row]) =>
      ownProp(ownProp(row, 'graph'), 'mean') ===
      ownProp(ownProp(row, 'baseline'), 'mean')
  );
  const baseQualMean = ownProp(
    ownProp(ownProp(methods, 'baseline'), 'qualifier'),
    'mean'
  );
  const qualSame = Object.values(methods).every(
    (row) => ownProp(ownProp(row, 'qualifier'), 'mean') === baseQualMean
  );
  const perScenario = ownProp(summary, 'perScenario');
  const leaders = Array.isArray(ownProp(summary, 'harvestLeaders'))
    ? summary.harvestLeaders
    : [];
  const rare = leaders.filter(
    (row) => isPlainRecord(row) && ownProp(row, 'instances') === perScenario
  );
  const rareText = rare.length
    ? rare.map((row) => `\`${escapeCell(ownProp(row, 'term'))}\``).join(', ')
    : 'none';
  const unionOppMean = ownProp(
    ownProp(ownProp(methods, 'union'), 'opposition'),
    'mean'
  );
  const baseOppMean = ownProp(
    ownProp(ownProp(methods, 'baseline'), 'opposition'),
    'mean'
  );
  const lift =
    typeof unionOppMean === 'number' &&
    typeof baseOppMean === 'number' &&
    Number.isFinite(unionOppMean) &&
    Number.isFinite(baseOppMean)
      ? pct(unionOppMean - baseOppMean).replace('%', ' percentage points')
      : 'n/a';
  return `## What moved

The union's opposition recall is ${lift} above the baseline. The scenarios where the union mean differs from the baseline are: ${movedText}. Unchanged scenarios: ${unchanged.join(', ') || 'none'}.

That lift is scenario B. Its baseline opposition coverage is ${pct(ownProp(ownProp(b, 'baseline'), 'mean'))}. ${bRaised ? `Morphology, the cue list, cue harvest, and the union all reach ${pct(ownProp(ownProp(b, 'union'), 'mean'))}.` : 'The method rows for B are in the table.'} Qualifier recall is ${qualSame ? `unchanged at ${pct(baseQualMean)} for every method` : 'reported in the method table'}. The opposition lift does not bring the qualifier passages in. The buried B contract is the fixture sentence that already contains the frozen cue \`cannot\`. Harvest terms that appear in exactly ${perScenario ?? 0} instances are ${rareText}. Record-level counts put every one of those terms on scenario B only. They are neighbors of that cue in the passage text. They were not written into the generator.

Scenario D stays at ${pct(ownProp(ownProp(d, 'baseline'), 'mean'))} on the baseline and ${pct(ownProp(ownProp(d, 'union'), 'mean'))} on the union. Every individual method is in the table. The passage that Experiment 1 could retrieve only with a hand-built query is still outside every blind frontier.

Scenario H baseline opposition coverage is ${pct(ownProp(ownProp(h, 'baseline'), 'mean'))}. Morphology is ${pct(ownProp(ownProp(h, 'morphology'), 'mean'))}. The cue list is ${pct(ownProp(ownProp(h, 'cues'), 'mean'))}. The union stays at ${pct(ownProp(ownProp(h, 'union'), 'mean'))}. On the instance records, the even variations are full coverage for the baseline and the union, and zero for morphology. The odd variations stay at half coverage for the baseline, morphology, and the union, and fall to zero for the cue list. The union keeps the baseline list, so H does not get worse in the union and does not get better. Morphology's gain on B is offset, in the morphology row, by that even-H loss. The morphology mean matches the baseline mean.

${graphSame ? 'The graph row matches the baseline on every adversarial scenario.' : 'The graph row is in the scenario table.'} \`expandQueryWithGraph\` changed ${ownProp(graph, 'queriesChanged') ?? 0} queries.`;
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

export function renderReport(summary) {
  if (!isPlainRecord(summary)) {
    throw new TypeError('renderReport requires a plain summary object.');
  }
  const methods = isPlainRecord(ownProp(summary, 'methods'))
    ? summary.methods
    : {};
  const names = Object.keys(methods);
  const header = [
    'Frontier',
    'Opposition recall@50',
    'Qualifier recall@50',
    'Support recall@50',
  ];
  const lines = [
    `| ${header.join(' | ')} |`,
    `| ${header.map(() => '---').join(' | ')} |`,
  ];
  for (const name of names) {
    const row = ownProp(methods, name);
    lines.push(
      `| ${escapeCell(name)} | ${statPct(ownProp(row, 'opposition'))} | ${statPct(ownProp(row, 'qualifier'))} | ${statPct(ownProp(row, 'support'))} |`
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
  const graph = isPlainRecord(ownProp(summary, 'graph')) ? summary.graph : {};
  const negative = isPlainRecord(ownProp(summary, 'negative'))
    ? summary.negative
    : {};
  const decision = isPlainRecord(ownProp(summary, 'decision'))
    ? summary.decision
    : {};
  const harvestLeaders = Array.isArray(ownProp(summary, 'harvestLeaders'))
    ? summary.harvestLeaders
    : [];
  return `# KAR Experiment 2 — blind frontier discovery

Commit: \`${ownProp(summary, 'commit') ?? 'n/a'}\`

Seed: \`${ownProp(summary, 'seed') ?? 'n/a'}\`

Fixtures: \`${ownProp(summary, 'generator') ?? 'n/a'}\` (the Experiment 1 corpus, unchanged)

Instances: ${ownProp(summary, 'instanceCount') ?? 0}${ownProp(summary, 'limited') ? ' (probe)' : ''}

Frontier version: \`${ownProp(summary, 'frontierVersion') ?? 'n/a'}\`

## Question

Can a deterministic generator, using only the original query and information Knolo already has, put the missing opposition and qualifier passages into a depth-50 candidate pool?

The Experiment 1 baseline on this corpus is opposition recall 78.1% at depth 50 and at depth 100, and qualifier recall 50.0%. Depth did not close the gap. The passages never received a lexical score.

## What the generator was not allowed to see

Relation labels, fact ids, required frontiers, \`counterQuery\`, and \`qualifierQuery\` stay inside the evaluator. The ranker receives \`id\`, \`heading\`, and \`text\`. The generators receive the query string and, for cue harvest only, that same raw text.

A source check refuses the generator file if it contains the distinctive hidden terms or the names of the withheld fields. Harvested terms may still coincide with hidden wording when a document's own sentence contains a frozen cue. Those coincidences are reported. They are not copied from the answer key into the source.

## Methods

All methods use the current lexical pipeline, including default pseudo-relevance expansion. Graph expansion stays off except in the one method that turns on the production expander.

- \`baseline\`: the original query. This must reproduce the Experiment 1 recall.
- \`graph\`: the original query with \`graph.expand: true\`, which calls \`expandQueryWithGraph\` on the claim graph \`buildPack\` already stores.
- \`morphology\`: rewrites of the query's own tokens (\`non-\`, \`cannot\`, \`may not\`, \`no\`, \`prohibited\`, \`without\`). No corpus.
- \`cues\`: the frozen cue list as a query, with no query-topic terms added.
- \`cue-harvest\`: up to 8 terms from sentences that contain a frozen cue, counted across the raw texts.
- \`union\`: the union of the top 50 blocks from baseline, graph, morphology, cues, and cue-harvest. This is the blind discovery pool. Each frontier contributes depth 50. The union can be larger than 50.

Recall is fact coverage of that pool, using fixture labels only after retrieval. A frontier with no required facts is omitted from the mean. An empty scored list counts as zero coverage of a required frontier.

Pre-registered gate, fixed before the run:

- Adversarial opposition recall of \`union\` at least 90%.
- Qualifier recall of \`union\` at least 85% on instances that require a qualifier.
- On scenario N, the union puts an unrequested contradiction in the pool on at most 10% of instances, and support recall does not fall more than 5 points from the baseline.

A miss means this corpus does not support raw-text deterministic discovery. It does not by itself design a claim layer.

## Results

${lines.join('\n')}

Opposition recall by scenario, adversarial scenarios plus N:

${scenarioLines.join('\n')}

Baseline reproduction against the Experiment 1 opposition figure of 78.1%: delta ${fmtNum(ownProp(summary, 'baselineDeltaToExperiment1'), 4)}.

${reading(summary)}

## Claim graph

Packs that contain a claim graph: ${ownProp(graph, 'packsWithGraph') ?? 0} of ${ownProp(graph, 'packs') ?? 0}. Mean nodes ${fmtNum(ownProp(graph, 'meanNodes'), 1)}. Mean edges ${fmtNum(ownProp(graph, 'meanEdges'), 1)}. Mean \`is\` edges ${fmtNum(ownProp(graph, 'meanIsEdges'), 1)}.

Queries changed by \`expandQueryWithGraph\`: ${ownProp(graph, 'queriesChanged') ?? 0} of ${ownProp(graph, 'packs') ?? 0}.

\`is\` edges whose object label shares no token with the query: mean ${fmtNum(ownProp(graph, 'meanUnreachedIsEdges'), 1)} per pack. These edges are stored from definitional sentences in the document text. The production expander walks out only from labels that equal or start with a query token, so an edge from "master subscription" to a definition is invisible to the query "customer cancel agreement".

Example unreached \`is\` edge, taken from the first pack that has one: ${ownProp(graph, 'exampleUnreached') ?? 'none'}.

## Negative control

Scenario N has no required opposition. An unrequested contradiction is in the corpus.

| Pool | Unrequested contradiction in the pool | Irrelevant passage in the pool | Support recall |
| --- | --- | --- | --- |
| Baseline top 50 | ${statPct(ownProp(negative, 'baselineUnrequested'))} | ${statPct(ownProp(negative, 'baselineIrrelevant'))} | ${statPct(ownProp(negative, 'baselineSupport'))} |
| Blind union | ${statPct(ownProp(negative, 'unionUnrequested'))} | ${statPct(ownProp(negative, 'unionIrrelevant'))} | ${statPct(ownProp(negative, 'unionSupport'))} |

The union rate matches the baseline rate, and support recall does not fall. On N-00 the corpus has 31 passages and the original query scores 10 of them. The unrequested contradiction shares no query token. With pseudo-relevance expansion left on, it still receives a weak score and sits at rank 10, so a depth-50 cutoff includes it. With expansion off, that passage is not scored. The irrelevant decoy is written to repeat the query, so the baseline pool contains it for an ordinary lexical match. The absolute 10% gate therefore fails on the baseline pool. The frontier union does not add either passage beyond that pool.

## Harvested terms

Most common cue-harvest terms across instances, with the number of instances that emitted each term:

${
  harvestLeaders
    .filter((row) => isPlainRecord(row))
    .map(
      (row) =>
        `- \`${escapeCell(ownProp(row, 'term'))}\` in ${ownProp(row, 'instances') ?? 0} instances`
    )
    .join('\n') || '- none'
}

Mean cue sentences per instance: ${fmtNum(ownProp(summary, 'meanCueSentences'), 2)}.

## Decision

${ownProp(decision, 'label') ?? 'INCONCLUSIVE'}

${ownProp(decision, 'prose') ?? ''}

## What this does not do

This experiment does not design KAR, does not change retrieval defaults, and does not treat a hand-authored opposing query as a generator. The exact set selector remains the Experiment 1 reference. A greedy approximation was already close to it at K = 5 when labels were supplied. Discovery is the open half.
`;
}
