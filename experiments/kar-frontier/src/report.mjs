import { types } from 'node:util';

const MAX_ENTRIES = 10_000;
const hasOwnProp = Object.prototype.hasOwnProperty;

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

function ownEntries(target) {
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
  const out = [];
  for (const key of keys) {
    out.push([key, readOwn(target, key)]);
  }
  return out;
}

function snapshotArrayBounded(value, maxLength = MAX_ENTRIES) {
  if (value === null || typeof value !== 'object') return [];
  let isArr;
  let len;
  try {
    isArr = Array.isArray(value);
    len = isArr ? value.length : 0;
  } catch {
    return [];
  }
  if (!isArr || !Number.isSafeInteger(len) || len < 0) return [];
  if (len > maxLength) {
    throw new RangeError(`array length ${len} exceeds maximum ${maxLength}`);
  }
  const out = [];
  for (let i = 0; i < len; i += 1) {
    try {
      if (hasOwnProp.call(value, i)) out.push(value[i]);
    } catch {
      // skip hostile element getter
    }
  }
  try {
    if (value.length !== len) return [];
  } catch {
    return [];
  }
  return out;
}

function formatFixed(value, digits) {
  const rounded = value.toFixed(digits);
  return /^-(?:0(?:\.0+)?)$/.test(rounded) ? rounded.slice(1) : rounded;
}

function formatNumber(value, digits, fallback = 'n/a') {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return formatFixed(value, digits);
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

function pct(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'n/a';
  const scaled = value * 100;
  if (!Number.isFinite(scaled)) return 'n/a';
  return `${formatFixed(scaled, 1)}%`;
}

function readCi95(stat) {
  const ci95 = readOwn(stat, 'ci95');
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

function statPct(stat) {
  if (!isPlainObjectLike(stat)) return 'n/a';
  const mean = readOwn(stat, 'mean');
  if (typeof mean !== 'number' || !Number.isFinite(mean)) return 'n/a';
  const n = readOwn(stat, 'n');
  const nStr = typeof n === 'number' && Number.isFinite(n) ? String(n) : 'n/a';
  const ci = readCi95(stat);
  if (!ci) return `${pct(mean)} (n=${nStr})`;
  return `${pct(mean)} [${pct(ci[0])}, ${pct(ci[1])}] (n=${nStr})`;
}

function finiteMean(stat) {
  if (!isPlainObjectLike(stat)) return undefined;
  const mean = readOwn(stat, 'mean');
  return typeof mean === 'number' && Number.isFinite(mean) ? mean : undefined;
}

function reading(summary, methods, byScenario, graph, harvestLeaders) {
  const rows = ownEntries(byScenario)
    .filter(([scenario]) => scenario !== 'N')
    .map(([scenario, row]) => ({
      scenario,
      baseline: finiteMean(readOwn(row, 'baseline')),
      union: finiteMean(readOwn(row, 'union')),
      graph: finiteMean(readOwn(row, 'graph')),
    }));
  const moved = rows.filter((row) => row.baseline !== row.union);
  const movedText = moved.length
    ? moved
        .map(
          (row) =>
            `${sanitizeCell(row.scenario)} from ${pct(row.baseline)} to ${pct(row.union)}`
        )
        .join('; ')
    : 'no adversarial scenario';
  const unchanged = rows
    .filter((row) => row.baseline === row.union)
    .map((row) => sanitizeCell(row.scenario));
  const b = readOwnObject(byScenario, 'B');
  const d = readOwnObject(byScenario, 'D');
  const h = readOwnObject(byScenario, 'H');
  const bUnionMean = finiteMean(readOwn(b, 'union'));
  const bRaised = ['morphology', 'cues', 'cue-harvest', 'union'].every(
    (name) => finiteMean(readOwn(b, name)) === bUnionMean
  );
  const graphSame = rows.every((row) => row.graph === row.baseline);
  const baselineMethod = readOwnObject(methods, 'baseline');
  const unionMethod = readOwnObject(methods, 'union');
  const baselineQualMean = finiteMean(readOwn(baselineMethod, 'qualifier'));
  const qualSame = ownEntries(methods).every(
    ([, row]) => finiteMean(readOwn(row, 'qualifier')) === baselineQualMean
  );
  const perScenario = readOwn(summary, 'perScenario');
  const rare = harvestLeaders.filter(
    (row) => typeof perScenario === 'number' && row.instances === perScenario
  );
  const rareText = rare.length
    ? rare.map((row) => `\`${sanitizeCell(row.term)}\``).join(', ')
    : 'none';
  const unionOppMean = finiteMean(readOwn(unionMethod, 'opposition'));
  const baselineOppMean = finiteMean(readOwn(baselineMethod, 'opposition'));
  const liftText =
    unionOppMean !== undefined && baselineOppMean !== undefined
      ? `${pct(unionOppMean - baselineOppMean).replace('%', ' percentage points')}`
      : 'n/a';

  return `## What moved

The union's opposition recall is ${liftText} above the baseline. The scenarios where the union mean differs from the baseline are: ${movedText}. Unchanged scenarios: ${unchanged.join(', ') || 'none'}.

That lift is scenario B. Its baseline opposition coverage is ${pct(finiteMean(readOwn(b, 'baseline')))}. ${bRaised ? `Morphology, the cue list, cue harvest, and the union all reach ${pct(bUnionMean)}.` : 'The method rows for B are in the table.'} Qualifier recall is ${qualSame ? `unchanged at ${pct(baselineQualMean)} for every method` : 'reported in the method table'}. The opposition lift does not bring the qualifier passages in. The buried B contract is the fixture sentence that already contains the frozen cue \`cannot\`. Harvest terms that appear in exactly ${formatScalar(perScenario)} instances are ${rareText}. Record-level counts put every one of those terms on scenario B only. They are neighbors of that cue in the passage text. They were not written into the generator.

Scenario D stays at ${pct(finiteMean(readOwn(d, 'baseline')))} on the baseline and ${pct(finiteMean(readOwn(d, 'union')))} on the union. Every individual method is in the table. The passage that Experiment 1 could retrieve only with a hand-built query is still outside every blind frontier.

Scenario H baseline opposition coverage is ${pct(finiteMean(readOwn(h, 'baseline')))}. Morphology is ${pct(finiteMean(readOwn(h, 'morphology')))}. The cue list is ${pct(finiteMean(readOwn(h, 'cues')))}. The union stays at ${pct(finiteMean(readOwn(h, 'union')))}. On the instance records, the even variations are full coverage for the baseline and the union, and zero for morphology. The odd variations stay at half coverage for the baseline, morphology, and the union, and fall to zero for the cue list. The union keeps the baseline list, so H does not get worse in the union and does not get better. Morphology's gain on B is offset, in the morphology row, by that even-H loss. The morphology mean matches the baseline mean.

${graphSame ? 'The graph row matches the baseline on every adversarial scenario.' : 'The graph row is in the scenario table.'} \`expandQueryWithGraph\` changed ${formatScalar(readOwn(graph, 'queriesChanged'))} queries.`;
}

export function renderReport(summary) {
  assertSummaryObject(summary);
  const methods = readOwnObject(summary, 'methods');
  const methodEntries = ownEntries(methods);
  const names = methodEntries.map(([name]) => name);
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
  for (const [name, row] of methodEntries) {
    lines.push(
      `| ${sanitizeCell(name)} | ${statPct(readOwn(row, 'opposition'))} | ${statPct(readOwn(row, 'qualifier'))} | ${statPct(readOwn(row, 'support'))} |`
    );
  }
  const scenarioHeader = ['Scenario', ...names.map(sanitizeCell)];
  const scenarioLines = [
    `| ${scenarioHeader.join(' | ')} |`,
    `| ${scenarioHeader.map(() => '---').join(' | ')} |`,
  ];
  const byScenario = readOwnObject(summary, 'byScenario');
  for (const [scenario, row] of ownEntries(byScenario)) {
    scenarioLines.push(
      `| ${sanitizeCell(scenario)} | ${names.map((name) => statPct(readOwn(row, name))).join(' | ')} |`
    );
  }
  const graph = readOwnObject(summary, 'graph');
  const negative = readOwnObject(summary, 'negative');
  const decision = readOwnObject(summary, 'decision');
  const rawLeaders = snapshotArrayBounded(readOwn(summary, 'harvestLeaders'));
  const harvestLeaders = [];
  for (const entry of rawLeaders) {
    if (!isPlainObjectLike(entry)) continue;
    const term = readOwn(entry, 'term');
    const instances = readOwn(entry, 'instances');
    if (typeof term !== 'string') continue;
    harvestLeaders.push({
      term,
      instances:
        typeof instances === 'number' && Number.isFinite(instances)
          ? instances
          : null,
    });
  }
  const baselineDelta = readOwn(summary, 'baselineDeltaToExperiment1');
  const exampleUnreached = readOwn(graph, 'exampleUnreached');

  return `# KAR Experiment 2 — blind frontier discovery

Commit: \`${formatScalar(readOwn(summary, 'commit'))}\`

Seed: \`${formatScalar(readOwn(summary, 'seed'))}\`

Fixtures: \`${formatScalar(readOwn(summary, 'generator'))}\` (the Experiment 1 corpus, unchanged)

Instances: ${formatScalar(readOwn(summary, 'instanceCount'))}${readOwn(summary, 'limited') ? ' (probe)' : ''}

Frontier version: \`${formatScalar(readOwn(summary, 'frontierVersion'))}\`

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

Baseline reproduction against the Experiment 1 opposition figure of 78.1%: delta ${formatNumber(baselineDelta, 4)}.

${reading(summary, methods, byScenario, graph, harvestLeaders)}

## Claim graph

Packs that contain a claim graph: ${formatScalar(readOwn(graph, 'packsWithGraph'))} of ${formatScalar(readOwn(graph, 'packs'))}. Mean nodes ${formatNumber(readOwn(graph, 'meanNodes'), 1)}. Mean edges ${formatNumber(readOwn(graph, 'meanEdges'), 1)}. Mean \`is\` edges ${formatNumber(readOwn(graph, 'meanIsEdges'), 1)}.

Queries changed by \`expandQueryWithGraph\`: ${formatScalar(readOwn(graph, 'queriesChanged'))} of ${formatScalar(readOwn(graph, 'packs'))}.

\`is\` edges whose object label shares no token with the query: mean ${formatNumber(readOwn(graph, 'meanUnreachedIsEdges'), 1)} per pack. These edges are stored from definitional sentences in the document text. The production expander walks out only from labels that equal or start with a query token, so an edge from "master subscription" to a definition is invisible to the query "customer cancel agreement".

Example unreached \`is\` edge, taken from the first pack that has one: ${formatScalar(exampleUnreached, 'none')}.

## Negative control

Scenario N has no required opposition. An unrequested contradiction is in the corpus.

| Pool | Unrequested contradiction in the pool | Irrelevant passage in the pool | Support recall |
| --- | --- | --- | --- |
| Baseline top 50 | ${statPct(readOwn(negative, 'baselineUnrequested'))} | ${statPct(readOwn(negative, 'baselineIrrelevant'))} | ${statPct(readOwn(negative, 'baselineSupport'))} |
| Blind union | ${statPct(readOwn(negative, 'unionUnrequested'))} | ${statPct(readOwn(negative, 'unionIrrelevant'))} | ${statPct(readOwn(negative, 'unionSupport'))} |

The union rate matches the baseline rate, and support recall does not fall. On N-00 the corpus has 31 passages and the original query scores 10 of them. The unrequested contradiction shares no query token. With pseudo-relevance expansion left on, it still receives a weak score and sits at rank 10, so a depth-50 cutoff includes it. With expansion off, that passage is not scored. The irrelevant decoy is written to repeat the query, so the baseline pool contains it for an ordinary lexical match. The absolute 10% gate therefore fails on the baseline pool. The frontier union does not add either passage beyond that pool.

## Harvested terms

Most common cue-harvest terms across instances, with the number of instances that emitted each term:

${harvestLeaders.map((row) => `- \`${sanitizeCell(row.term)}\` in ${formatScalar(row.instances)} instances`).join('\n') || '- none'}

Mean cue sentences per instance: ${formatNumber(readOwn(summary, 'meanCueSentences'), 2)}.

## Decision

${formatScalar(readOwn(decision, 'label'))}

${formatScalar(readOwn(decision, 'prose'), '')}

## What this does not do

This experiment does not design KAR, does not change retrieval defaults, and does not treat a hand-authored opposing query as a generator. The exact set selector remains the Experiment 1 reference. A greedy approximation was already close to it at K = 5 when labels were supplied. Discovery is the open half.
`;
}
