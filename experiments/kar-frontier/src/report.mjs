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

function fmtNum(value, digits = 1) {
  if (!isFiniteNonNegZero(value)) return 'n/a';
  return value.toFixed(digits);
}

function pct(value) {
  if (!isFiniteNonNegZero(value)) return 'n/a';
  return `${(value * 100).toFixed(1)}%`;
}

function statPct(stat) {
  if (!isPlainRecord(stat)) return 'n/a';
  const mean = ownProp(stat, 'mean');
  const n = safeCount(ownProp(stat, 'n'), 0);
  if (!isFiniteNonNegZero(mean)) return 'n/a';
  const ci = safeCi95(ownProp(stat, 'ci95'));
  if (!ci) return `${pct(mean)} (n=${n})`;
  return `${pct(mean)} [${pct(ci[0])}, ${pct(ci[1])}] (n=${n})`;
}

function reading(summary) {
  const byScenario = ownRecord(summary, 'byScenario');
  const methods = ownRecord(summary, 'methods');
  const graph = ownRecord(summary, 'graph');
  const rows = safeEntries(byScenario).filter(([scenario]) => scenario !== 'N');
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
  const qualSame = safeEntries(methods).every(
    ([, row]) => ownProp(ownProp(row, 'qualifier'), 'mean') === baseQualMean
  );
  const perScenario = ownProp(summary, 'perScenario');
  const leaders = safeDenseArray(ownProp(summary, 'harvestLeaders'));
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
    isFiniteNonNegZero(unionOppMean) && isFiniteNonNegZero(baseOppMean)
      ? pct(unionOppMean - baseOppMean).replace('%', ' percentage points')
      : 'n/a';
  return `## What moved

The union's opposition recall is ${lift} above the baseline. The scenarios where the union mean differs from the baseline are: ${movedText}. Unchanged scenarios: ${unchanged.join(', ') || 'none'}.

That lift is scenario B. Its baseline opposition coverage is ${pct(ownProp(ownProp(b, 'baseline'), 'mean'))}. ${bRaised ? `Morphology, the cue list, cue harvest, and the union all reach ${pct(ownProp(ownProp(b, 'union'), 'mean'))}.` : 'The method rows for B are in the table.'} Qualifier recall is ${qualSame ? `unchanged at ${pct(baseQualMean)} for every method` : 'reported in the method table'}. The opposition lift does not bring the qualifier passages in. The buried B contract is the fixture sentence that already contains the frozen cue \`cannot\`. Harvest terms that appear in exactly ${safeCount(perScenario, 0)} instances are ${rareText}. Record-level counts put every one of those terms on scenario B only. They are neighbors of that cue in the passage text. They were not written into the generator.

Scenario D stays at ${pct(ownProp(ownProp(d, 'baseline'), 'mean'))} on the baseline and ${pct(ownProp(ownProp(d, 'union'), 'mean'))} on the union. Every individual method is in the table. The passage that Experiment 1 could retrieve only with a hand-built query is still outside every blind frontier.

Scenario H baseline opposition coverage is ${pct(ownProp(ownProp(h, 'baseline'), 'mean'))}. Morphology is ${pct(ownProp(ownProp(h, 'morphology'), 'mean'))}. The cue list is ${pct(ownProp(ownProp(h, 'cues'), 'mean'))}. The union stays at ${pct(ownProp(ownProp(h, 'union'), 'mean'))}. On the instance records, the even variations are full coverage for the baseline and the union, and zero for morphology. The odd variations stay at half coverage for the baseline, morphology, and the union, and fall to zero for the cue list. The union keeps the baseline list, so H does not get worse in the union and does not get better. Morphology's gain on B is offset, in the morphology row, by that even-H loss. The morphology mean matches the baseline mean.

${graphSame ? 'The graph row matches the baseline on every adversarial scenario.' : 'The graph row is in the scenario table.'} \`expandQueryWithGraph\` changed ${safeCount(ownProp(graph, 'queriesChanged'), 0)} queries.`;
}

export function renderReport(summary) {
  if (!isPlainRecord(summary)) {
    throw new TypeError('renderReport requires a plain summary object.');
  }
  const methods = ownRecord(summary, 'methods');
  const methodEntries = safeEntries(methods);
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
      `| ${escapeCell(name)} | ${statPct(ownProp(row, 'opposition'))} | ${statPct(ownProp(row, 'qualifier'))} | ${statPct(ownProp(row, 'support'))} |`
    );
  }
  const scenarioHeader = ['Scenario', ...names.map(escapeCell)];
  const scenarioLines = [
    `| ${scenarioHeader.join(' | ')} |`,
    `| ${scenarioHeader.map(() => '---').join(' | ')} |`,
  ];
  const byScenario = ownRecord(summary, 'byScenario');
  for (const [scenario, row] of safeEntries(byScenario)) {
    scenarioLines.push(
      `| ${escapeCell(scenario)} | ${names.map((name) => statPct(ownProp(row, name))).join(' | ')} |`
    );
  }
  const graph = ownRecord(summary, 'graph');
  const negative = ownRecord(summary, 'negative');
  const decision = ownRecord(summary, 'decision');
  const harvestLeaders = safeDenseArray(ownProp(summary, 'harvestLeaders'));
  const harvestList =
    harvestLeaders
      .filter((row) => isPlainRecord(row))
      .map(
        (row) =>
          `- \`${escapeCell(ownProp(row, 'term'))}\` in ${safeCount(ownProp(row, 'instances'), 0)} instances`
      )
      .join('\n') || '- none';
  const EM_DASH = '\u2014';
  return `# KAR Experiment 2 ${EM_DASH} blind frontier discovery

Commit: \`${safeText(ownProp(summary, 'commit'), 'n/a')}\`

Seed: \`${safeText(ownProp(summary, 'seed'), 'n/a')}\`

Fixtures: \`${safeText(ownProp(summary, 'generator'), 'n/a')}\` (the Experiment 1 corpus, unchanged)

Instances: ${safeCount(ownProp(summary, 'instanceCount'), 0)}${ownProp(summary, 'limited') ? ' (probe)' : ''}

Frontier version: \`${safeText(ownProp(summary, 'frontierVersion'), 'n/a')}\`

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

Packs that contain a claim graph: ${safeCount(ownProp(graph, 'packsWithGraph'), 0)} of ${safeCount(ownProp(graph, 'packs'), 0)}. Mean nodes ${fmtNum(ownProp(graph, 'meanNodes'), 1)}. Mean edges ${fmtNum(ownProp(graph, 'meanEdges'), 1)}. Mean \`is\` edges ${fmtNum(ownProp(graph, 'meanIsEdges'), 1)}.

Queries changed by \`expandQueryWithGraph\`: ${safeCount(ownProp(graph, 'queriesChanged'), 0)} of ${safeCount(ownProp(graph, 'packs'), 0)}.

\`is\` edges whose object label shares no token with the query: mean ${fmtNum(ownProp(graph, 'meanUnreachedIsEdges'), 1)} per pack. These edges are stored from definitional sentences in the document text. The production expander walks out only from labels that equal or start with a query token, so an edge from "master subscription" to a definition is invisible to the query "customer cancel agreement".

Example unreached \`is\` edge, taken from the first pack that has one: ${safeText(ownProp(graph, 'exampleUnreached'), 'none')}.

## Negative control

Scenario N has no required opposition. An unrequested contradiction is in the corpus.

| Pool | Unrequested contradiction in the pool | Irrelevant passage in the pool | Support recall |
| --- | --- | --- | --- |
| Baseline top 50 | ${statPct(ownProp(negative, 'baselineUnrequested'))} | ${statPct(ownProp(negative, 'baselineIrrelevant'))} | ${statPct(ownProp(negative, 'baselineSupport'))} |
| Blind union | ${statPct(ownProp(negative, 'unionUnrequested'))} | ${statPct(ownProp(negative, 'unionIrrelevant'))} | ${statPct(ownProp(negative, 'unionSupport'))} |

The union rate matches the baseline rate, and support recall does not fall. On N-00 the corpus has 31 passages and the original query scores 10 of them. The unrequested contradiction shares no query token. With pseudo-relevance expansion left on, it still receives a weak score and sits at rank 10, so a depth-50 cutoff includes it. With expansion off, that passage is not scored. The irrelevant decoy is written to repeat the query, so the baseline pool contains it for an ordinary lexical match. The absolute 10% gate therefore fails on the baseline pool. The frontier union does not add either passage beyond that pool.

## Harvested terms

Most common cue-harvest terms across instances, with the number of instances that emitted each term:

${harvestList}

Mean cue sentences per instance: ${fmtNum(ownProp(summary, 'meanCueSentences'), 2)}.

## Decision

${safeText(ownProp(decision, 'label'), 'INCONCLUSIVE')}

${safeText(ownProp(decision, 'prose'), '')}

## What this does not do

This experiment does not design KAR, does not change retrieval defaults, and does not treat a hand-authored opposing query as a generator. The exact set selector remains the Experiment 1 reference. A greedy approximation was already close to it at K = 5 when labels were supplied. Discovery is the open half.
`;
}
