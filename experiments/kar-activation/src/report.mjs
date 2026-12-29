import { types } from 'node:util';

const MAX_SECTION_ENTRIES = 10_000;

function isRecordObject(value) {
  if (typeof value !== 'object' || value === null) return false;
  try {
    if (
      Array.isArray(value) ||
      ArrayBuffer.isView(value) ||
      types.isBoxedPrimitive(value)
    ) {
      return false;
    }
    Reflect.getPrototypeOf(value);
    return true;
  } catch {
    return false;
  }
}

function readOwn(obj, key) {
  if (!isRecordObject(obj)) return undefined;
  try {
    if (!Object.hasOwn(obj, key)) return undefined;
    return obj[key];
  } catch {
    return undefined;
  }
}

function readOwnRecord(obj, key) {
  const value = readOwn(obj, key);
  return isRecordObject(value) ? value : null;
}

function ownKeysBounded(obj, label) {
  if (!isRecordObject(obj)) return [];
  let keys;
  try {
    keys = Object.keys(obj);
  } catch {
    return [];
  }
  if (keys.length > MAX_SECTION_ENTRIES) {
    throw new RangeError(
      `${label} exceeds maximum of ${MAX_SECTION_ENTRIES} entries`
    );
  }
  return keys;
}

function compareCodeUnits(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function formatFixed(value, digits) {
  const formatted = value.toFixed(digits);
  return /^-0(?:\.0+)?$/.test(formatted) ? formatted.slice(1) : formatted;
}

function pct(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'n/a';
  const scaled = value * 100;
  if (!Number.isFinite(scaled)) return 'n/a';
  return `${formatFixed(scaled, 1)}%`;
}

function num(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'n/a';
  return formatFixed(value, 2);
}

function delta4(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'n/a';
  return formatFixed(value, 4);
}

function safeCount(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'n/a';
  return String(Object.is(value, -0) ? 0 : value);
}

function sanitizeCell(value) {
  return String(value)
    .replace(/\|/g, '\\|')
    .replace(/[\r\n]+/g, ' ');
}

function safeText(value, fallback = 'n/a') {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(Object.is(value, -0) ? 0 : value);
  }
  return fallback;
}

function readCi95(ci95) {
  if (typeof ci95 !== 'object' || ci95 === null) return null;
  try {
    if (!Array.isArray(ci95)) return null;
    const len = ci95.length;
    if (!Number.isSafeInteger(len) || len < 2) return null;
    if (!Object.hasOwn(ci95, 0) || !Object.hasOwn(ci95, 1)) return null;
    const lo = ci95[0];
    const hi = ci95[1];
    if (ci95.length !== len) return null;
    if (typeof lo !== 'number' || !Number.isFinite(lo)) return null;
    if (typeof hi !== 'number' || !Number.isFinite(hi)) return null;
    return [lo, hi];
  } catch {
    return null;
  }
}

function statPct(stat) {
  if (!isRecordObject(stat)) return 'n/a';
  const mean = readOwn(stat, 'mean');
  if (typeof mean !== 'number' || !Number.isFinite(mean)) return 'n/a';
  const nText = safeCount(readOwn(stat, 'n'));
  const ci = readCi95(readOwn(stat, 'ci95'));
  if (!ci) return `${pct(mean)} (n=${nText})`;
  return `${pct(mean)} [${pct(ci[0])}, ${pct(ci[1])}] (n=${nText})`;
}

export function renderReport(summary) {
  if (!isRecordObject(summary)) {
    throw new TypeError('renderReport expects a non-null summary object');
  }

  const methods = readOwnRecord(summary, 'methods');
  const names = ownKeysBounded(methods, 'summary.methods');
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
    const row = readOwnRecord(methods, name);
    const d50 = readOwnRecord(row, '50');
    const d10 = readOwnRecord(row, '10');
    const d20 = readOwnRecord(row, '20');
    lines.push(
      `| ${sanitizeCell(name)} | ${statPct(readOwn(d50, 'opposition'))} | ${statPct(readOwn(d50, 'qualifier'))} | ${statPct(readOwn(d50, 'support'))} | ${statPct(readOwn(d10, 'opposition'))} | ${statPct(readOwn(d20, 'opposition'))} |`
    );
  }

  const byScenario = readOwnRecord(summary, 'byScenario');
  const scenarioHeader = ['Scenario', ...names.map((name) => sanitizeCell(name))];
  const scenarioLines = [
    `| ${scenarioHeader.join(' | ')} |`,
    `| ${scenarioHeader.map(() => '---').join(' | ')} |`,
  ];
  for (const scenario of ownKeysBounded(byScenario, 'summary.byScenario')) {
    const row = readOwnRecord(byScenario, scenario);
    scenarioLines.push(
      `| ${sanitizeCell(scenario)} | ${names.map((name) => statPct(readOwn(row, name))).join(' | ')} |`
    );
  }

  const activity = readOwnRecord(summary, 'activity');
  const activityLines = ownKeysBounded(activity, 'summary.activity').map(
    (name) => {
      const row = readOwnRecord(activity, name);
      return `| ${sanitizeCell(name)} | ${num(readOwn(row, 'meanTerms'))} | ${num(readOwn(row, 'meanAnchored'))} | ${num(readOwn(row, 'meanEdges'))} | ${safeCount(readOwn(row, 'queriesChanged'))} |`;
    }
  );

  const graph = readOwnRecord(summary, 'graph');
  const predicateTotals = readOwnRecord(graph, 'predicateTotals');
  const predicateEntries = [];
  for (const name of ownKeysBounded(
    predicateTotals,
    'summary.graph.predicateTotals'
  )) {
    const count = readOwn(predicateTotals, name);
    if (typeof count !== 'number' || !Number.isFinite(count)) continue;
    predicateEntries.push([name, Object.is(count, -0) ? 0 : count]);
  }
  const predicates = predicateEntries
    .sort((a, b) =>
      a[1] !== b[1] ? (b[1] > a[1] ? 1 : -1) : compareCodeUnits(a[0], b[0])
    )
    .map(([name, count]) => `- \`${name}\`: ${count}`)
    .join('\n');

  const negative = readOwnRecord(summary, 'negative');
  const negativeLines = [10, 20, 50].map((depth) => {
    const row = readOwnRecord(negative, String(depth));
    return `| ${depth} | ${statPct(readOwn(row, 'baselineUnrequested'))} | ${statPct(readOwn(row, 'unionUnrequested'))} | ${statPct(readOwn(row, 'ceilingUnrequested'))} | ${statPct(readOwn(row, 'baselineIrrelevant'))} | ${statPct(readOwn(row, 'unionSupport'))} |`;
  });

  const negativeMeansEqual = [10, 20, 50].every((depth) => {
    const row = readOwnRecord(negative, String(depth));
    const baseMean = readOwn(readOwnRecord(row, 'baselineUnrequested'), 'mean');
    const unionMean = readOwn(readOwnRecord(row, 'unionUnrequested'), 'mean');
    return (
      typeof baseMean === 'number' &&
      Number.isFinite(baseMean) &&
      typeof unionMean === 'number' &&
      Number.isFinite(unionMean) &&
      baseMean === unionMean
    );
  });

  const ranks = readOwnRecord(summary, 'ranks');
  const ceilingOpp = readOwnRecord(ranks, 'ceilingOpposition');
  const baselineOpp = readOwnRecord(ranks, 'baselineOpposition');
  const ceilingQual = readOwnRecord(ranks, 'ceilingQualifier');
  const unrequestedRank = readOwnRecord(summary, 'unrequestedRank');
  const decision = readOwnRecord(summary, 'decision');

  return `# KAR Experiment 3 — blind relationship activation

Commit: \`${safeText(readOwn(summary, 'commit'))}\`

Seed: \`${safeText(readOwn(summary, 'seed'))}\`

Fixtures: \`${safeText(readOwn(summary, 'generator'))}\` for the adversarial corpus. Scenario N is padded to ${safeCount(readOwn(summary, 'negativeCorpusMin'))} documents for this run only.

Instances: ${safeCount(readOwn(summary, 'instanceCount'))}${readOwn(summary, 'limited') === true ? ' (probe)' : ''}

Activation version: \`${safeText(readOwn(summary, 'activationVersion'))}\`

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

Baseline reproduction against the Experiment 1 opposition figure of 78.1%: delta ${delta4(readOwn(summary, 'baselineDeltaToExperiment1'))}.

## What the anchors emitted

| Strategy | Mean extra terms | Mean anchored nodes | Mean edges touched | Instances with any extra term |
| --- | --- | --- | --- | --- |
${activityLines.join('\n')}

Production \`expandQueryWithGraph\` changed ${safeCount(readOwn(summary, 'prefixQueriesChanged'))} of ${safeCount(readOwn(graph, 'packs'))} queries.

## Claim graph

Mean nodes ${num(readOwn(graph, 'meanNodes'))}. Mean edges ${num(readOwn(graph, 'meanEdges'))}.

Predicate totals across packs:

${predicates || '- none'}

Example stored \`is\` edge whose object shares no query token, from the first pack that has one: ${safeText(readOwn(graph, 'exampleUnreached'), 'none')}.

Ceiling opposition rank, adversarial instances that require opposition: scored ${safeCount(readOwn(ceilingOpp, 'scored'))} of ${safeCount(readOwn(ceilingOpp, 'eligible'))}, median rank ${safeCount(readOwn(ceilingOpp, 'median'))}, inside rank 10 on ${safeCount(readOwn(ceilingOpp, 'within10'))}. Baseline opposition inside rank 10: ${safeCount(readOwn(baselineOpp, 'within10'))} of ${safeCount(readOwn(baselineOpp, 'eligible'))}.

Ceiling qualifier rank, instances that require a qualifier: scored ${safeCount(readOwn(ceilingQual, 'scored'))} of ${safeCount(readOwn(ceilingQual, 'eligible'))}, median rank ${safeCount(readOwn(ceilingQual, 'median'))}, inside rank 10 on ${safeCount(readOwn(ceilingQual, 'within10'))}. A depth-50 hit with a deep median rank is a weak tail score inside a short list, not a top-of-list term match.

## Negative control

Scenario N is padded with warehouse notes to ${safeCount(readOwn(summary, 'negativeCorpusMin'))} documents. The notes are not definitional sentences. The original unrequested contradiction and the high-lex decoy stay in the corpus. Mean baseline rank of the unrequested contradiction, when it receives a score: ${num(readOwn(unrequestedRank, 'mean'))}. Instances where it receives no score: ${safeCount(readOwn(unrequestedRank, 'missing'))}.

| Depth | Baseline unrequested | Union unrequested | Ceiling unrequested | Baseline irrelevant | Union support |
| --- | --- | --- | --- | --- | --- |
${negativeLines.join('\n')}

${negativeMeansEqual ? 'The union inclusion rate equals the baseline rate at every depth. The anchors do not add the unrequested contradiction. Its mean baseline rank is 10, and none of the negative instances leave it unscored. Warehouse padding does not enter the scored list, so the 500-document corpus still has a short scored list and depth 10 contains that contradiction for the original query.' : 'The union and baseline inclusion rates differ. See the table.'}

## Decision

${safeText(readOwn(decision, 'label'))}

${safeText(readOwn(decision, 'prose'))}

## What this does not do

This experiment does not design KAR, does not add relation types to the extractor, and does not treat a hand-authored opposing query or a cue list as a generator. The minimum-set selector remains the Experiment 1 reference. Raw-text negation rewriting stays retired.
`;
}
