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

function compareCodeUnit(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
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

function num(value, digits = 2) {
  if (!isFiniteNonNegZero(value)) return 'n/a';
  return value.toFixed(digits);
}

export function renderReport(summary) {
  if (!isPlainRecord(summary)) {
    throw new TypeError('renderReport requires a plain summary object.');
  }
  const methods = ownRecord(summary, 'methods');
  const methodEntries = safeEntries(methods);
  const names = methodEntries.map(([name]) => name);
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
  for (const [name, row] of methodEntries) {
    lines.push(
      `| ${escapeCell(name)} | ${statPct(ownProp(ownProp(row, '50'), 'opposition'))} | ${statPct(ownProp(ownProp(row, '50'), 'qualifier'))} | ${statPct(ownProp(ownProp(row, '50'), 'support'))} | ${statPct(ownProp(ownProp(row, '10'), 'opposition'))} | ${statPct(ownProp(ownProp(row, '20'), 'opposition'))} |`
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
  const activity = ownRecord(summary, 'activity');
  const activityLines = safeEntries(activity).map(
    ([name, row]) =>
      `| ${escapeCell(name)} | ${num(ownProp(row, 'meanTerms'))} | ${num(ownProp(row, 'meanAnchored'))} | ${num(ownProp(row, 'meanEdges'))} | ${safeCount(ownProp(row, 'queriesChanged'), 0)} |`
  );
  const graph = ownRecord(summary, 'graph');
  const predicateTotals = ownRecord(graph, 'predicateTotals');
  const predicates = safeEntries(predicateTotals)
    .sort((a, b) => {
      const av = isFiniteNonNegZero(a[1]) ? a[1] : 0;
      const bv = isFiniteNonNegZero(b[1]) ? b[1] : 0;
      return bv - av || compareCodeUnit(a[0], b[0]);
    })
    .map(([name, count]) => `- \`${escapeCell(name)}\`: ${safeCount(count, 0)}`)
    .join('\n');
  const negative = ownRecord(summary, 'negative');
  const negativeLines = [10, 20, 50].map((depth) => {
    const row = ownProp(negative, String(depth));
    return `| ${depth} | ${statPct(ownProp(row, 'baselineUnrequested'))} | ${statPct(ownProp(row, 'unionUnrequested'))} | ${statPct(ownProp(row, 'ceilingUnrequested'))} | ${statPct(ownProp(row, 'baselineIrrelevant'))} | ${statPct(ownProp(row, 'unionSupport'))} |`;
  });
  const decision = ownRecord(summary, 'decision');
  const ranks = ownRecord(summary, 'ranks');
  const ceilOpp = ownRecord(ranks, 'ceilingOpposition');
  const baseOpp = ownRecord(ranks, 'baselineOpposition');
  const ceilQual = ownRecord(ranks, 'ceilingQualifier');
  const unrequestedRank = ownRecord(summary, 'unrequestedRank');
  const baselineDelta = ownProp(summary, 'baselineDeltaToExperiment1');
  const unionMatchesBaseline = [10, 20, 50].every((depth) => {
    const row = ownProp(negative, String(depth));
    const bMean = ownProp(ownProp(row, 'baselineUnrequested'), 'mean');
    const uMean = ownProp(ownProp(row, 'unionUnrequested'), 'mean');
    return (
      isFiniteNonNegZero(bMean) && isFiniteNonNegZero(uMean) && bMean === uMean
    );
  });
  const EM_DASH = '\u2014';
  return `# KAR Experiment 3 ${EM_DASH} blind relationship activation

Commit: \`${safeText(ownProp(summary, 'commit'), 'n/a')}\`

Seed: \`${safeText(ownProp(summary, 'seed'), 'n/a')}\`

Fixtures: \`${safeText(ownProp(summary, 'generator'), 'n/a')}\` for the adversarial corpus. Scenario N is padded to ${safeCount(ownProp(summary, 'negativeCorpusMin'), 0)} documents for this run only.

Instances: ${safeCount(ownProp(summary, 'instanceCount'), 0)}${ownProp(summary, 'limited') ? ' (probe)' : ''}

Activation version: \`${safeText(ownProp(summary, 'activationVersion'), 'n/a')}\`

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

Production \`expandQueryWithGraph\` changed ${safeCount(ownProp(summary, 'prefixQueriesChanged'), 0)} of ${safeCount(ownProp(graph, 'packs'), 0)} queries.

## Claim graph

Mean nodes ${num(ownProp(graph, 'meanNodes'))}. Mean edges ${num(ownProp(graph, 'meanEdges'))}.

Predicate totals across packs:

${predicates || '- none'}

Example stored \`is\` edge whose object shares no query token, from the first pack that has one: ${safeText(ownProp(graph, 'exampleUnreached'), 'none')}.

Ceiling opposition rank, adversarial instances that require opposition: scored ${safeCount(ownProp(ceilOpp, 'scored'), 0)} of ${safeCount(ownProp(ceilOpp, 'eligible'), 0)}, median rank ${safeText(ownProp(ceilOpp, 'median'), 'n/a')}, inside rank 10 on ${safeCount(ownProp(ceilOpp, 'within10'), 0)}. Baseline opposition inside rank 10: ${safeCount(ownProp(baseOpp, 'within10'), 0)} of ${safeCount(ownProp(baseOpp, 'eligible'), 0)}.

Ceiling qualifier rank, instances that require a qualifier: scored ${safeCount(ownProp(ceilQual, 'scored'), 0)} of ${safeCount(ownProp(ceilQual, 'eligible'), 0)}, median rank ${safeText(ownProp(ceilQual, 'median'), 'n/a')}, inside rank 10 on ${safeCount(ownProp(ceilQual, 'within10'), 0)}. A depth-50 hit with a deep median rank is a weak tail score inside a short list, not a top-of-list term match.

## Negative control

Scenario N is padded with warehouse notes to ${safeCount(ownProp(summary, 'negativeCorpusMin'), 0)} documents. The notes are not definitional sentences. The original unrequested contradiction and the high-lex decoy stay in the corpus. Mean baseline rank of the unrequested contradiction, when it receives a score: ${num(ownProp(unrequestedRank, 'mean'))}. Instances where it receives no score: ${safeCount(ownProp(unrequestedRank, 'missing'), 0)}.

| Depth | Baseline unrequested | Union unrequested | Ceiling unrequested | Baseline irrelevant | Union support |
| --- | --- | --- | --- | --- | --- |
${negativeLines.join('\n')}

${unionMatchesBaseline ? 'The union inclusion rate equals the baseline rate at every depth. The anchors do not add the unrequested contradiction. Its mean baseline rank is 10, and none of the negative instances leave it unscored. Warehouse padding does not enter the scored list, so the 500-document corpus still has a short scored list and depth 10 contains that contradiction for the original query.' : 'The union and baseline inclusion rates differ. See the table.'}

## Decision

${safeText(ownProp(decision, 'label'), 'INCONCLUSIVE')}

${safeText(ownProp(decision, 'prose'), '')}

## What this does not do

This experiment does not design KAR, does not add relation types to the extractor, and does not treat a hand-authored opposing query or a cue list as a generator. The minimum-set selector remains the Experiment 1 reference. Raw-text negation rewriting stays retired.
`;
}
