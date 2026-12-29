import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { renderReport } from '../src/report.mjs';

const SUMMARY_PATH = path.resolve(
  import.meta.dirname,
  '../results/summary.json'
);

function makeMinimalSummary() {
  const stat = (mean, n = 10, ci95 = [0.4, 0.6]) => ({ mean, n, ci95 });
  return {
    commit: 'abc1234',
    seed: 20261009,
    generator: 'kar-theory-fixtures-1',
    activationVersion: 'kar-activation-blind-1',
    instanceCount: 20,
    limited: false,
    negativeCorpusMin: 500,
    baselineDeltaToExperiment1: 0,
    prefixQueriesChanged: 2,
    methods: {
      baseline: {
        10: { opposition: stat(0.5), qualifier: stat(0.5), support: stat(0.9) },
        20: { opposition: stat(0.6), qualifier: stat(0.5), support: stat(0.9) },
        50: { opposition: stat(0.7), qualifier: stat(0.5), support: stat(0.9) },
      },
    },
    byScenario: {
      A: { baseline: stat(0.7) },
    },
    activity: {
      baseline: {
        meanTerms: 1.5,
        meanAnchored: 0.5,
        meanEdges: 2,
        queriesChanged: 3,
      },
    },
    graph: {
      packs: 10,
      meanNodes: 4.5,
      meanEdges: 6.25,
      predicateTotals: { is: 5, ref: 2 },
      exampleUnreached: 'a is b',
    },
    ranks: {
      ceilingOpposition: { scored: 10, eligible: 10, median: 2, within10: 9 },
      baselineOpposition: { scored: 10, eligible: 10, median: 3, within10: 8 },
      ceilingQualifier: { scored: 5, eligible: 5, median: 4, within10: 4 },
    },
    unrequestedRank: { mean: 10, missing: 0 },
    negative: {
      10: {
        baselineUnrequested: stat(0.1),
        unionUnrequested: stat(0.1),
        ceilingUnrequested: stat(0.2),
        baselineIrrelevant: stat(0.05),
        unionSupport: stat(0.95),
      },
      20: {
        baselineUnrequested: stat(0.1),
        unionUnrequested: stat(0.1),
        ceilingUnrequested: stat(0.2),
        baselineIrrelevant: stat(0.05),
        unionSupport: stat(0.95),
      },
      50: {
        baselineUnrequested: stat(0.1),
        unionUnrequested: stat(0.1),
        ceilingUnrequested: stat(0.2),
        baselineIrrelevant: stat(0.05),
        unionSupport: stat(0.95),
      },
    },
    decision: { label: 'PASS', prose: 'All gates passed.' },
  };
}

test('renderReport validates top-level summary and rejects null, primitives, arrays, and revoked Proxies', () => {
  const revoked = Proxy.revocable(makeMinimalSummary(), {});
  revoked.revoke();

  for (const bad of [null, undefined, 42, 'summary', true, [], revoked.proxy]) {
    assert.throws(() => renderReport(bad), {
      name: 'TypeError',
      message: /summary object/i,
    });
  }
});

test('renderReport rejects non-finite, coerced, and negative-zero numeric formatting', () => {
  const summary = makeMinimalSummary();
  summary.baselineDeltaToExperiment1 = -0.00001;
  summary.methods.baseline[50].opposition = {
    mean: -0.0001,
    n: 10,
    ci95: [-0.0, Infinity],
  };
  summary.methods.baseline[50].qualifier = {
    mean: Infinity,
    n: 10,
    ci95: [0.1, 0.2],
  };
  summary.methods.baseline[50].support = {
    mean: '0.9',
    n: 10,
    ci95: [0.8, 1.0],
  };
  summary.methods.baseline[10].opposition = { mean: true, n: 10, ci95: [0, 1] };
  summary.activity.baseline.meanTerms = -0.001;
  summary.activity.baseline.meanAnchored = Infinity;
  summary.activity.baseline.meanEdges = '3.5';

  const md = renderReport(summary);
  assert.ok(!md.includes('-0.0%'), 'must not render -0.0%');
  assert.ok(!md.includes('-0.00'), 'must not render -0.00 or -0.0000');
  assert.ok(!md.includes('Infinity'), 'must not render Infinity');
  assert.ok(
    md.includes('delta 0.0000.'),
    'tiny negative delta should normalize to 0.0000'
  );
  assert.ok(
    md.includes('| baseline | 0.0% (n=10) | n/a | n/a | n/a |'),
    'non-finite/coerced stats must render n/a and incomplete ci95 must omit bracket'
  );
  assert.ok(
    md.includes('| baseline | 0.00 | n/a | n/a | 3 |'),
    'non-finite/coerced activity metrics must render n/a'
  );
});

test('renderReport guards prototype inheritance, missing sections, and revoked nested Proxies', () => {
  const protoRow = {
    50: {
      opposition: { mean: 0.99, n: 99, ci95: [0.9, 1] },
      qualifier: { mean: 0.99, n: 99, ci95: [0.9, 1] },
      support: { mean: 0.99, n: 99, ci95: [0.9, 1] },
    },
    10: { opposition: { mean: 0.99, n: 99, ci95: [0.9, 1] } },
    20: { opposition: { mean: 0.99, n: 99, ci95: [0.9, 1] } },
  };
  const revokedNested = Proxy.revocable(
    { mean: 0.5, n: 5, ci95: [0.4, 0.6] },
    {}
  );
  revokedNested.revoke();

  const summary = {
    methods: {
      inheritedOnly: Object.create(protoRow),
      revokedStat: { 50: { opposition: revokedNested.proxy } },
    },
    byScenario: {
      S1: Object.create({
        inheritedOnly: { mean: 0.88, n: 8, ci95: [0.8, 0.9] },
      }),
    },
    graph: {
      predicateTotals: Object.assign(Object.create({ leaked: 999 }), {
        valid: 3,
        bad: Infinity,
        nanVal: Number.NaN,
      }),
    },
    negative: {
      10: {},
      20: {},
      50: {},
    },
  };

  const md = renderReport(summary);
  assert.ok(
    !md.includes('99.0%'),
    'must not read prototype-inherited method depth rows'
  );
  assert.ok(
    !md.includes('88.0%'),
    'must not read prototype-inherited scenario stats'
  );
  assert.ok(
    !md.includes('leaked'),
    'must not read prototype-inherited predicateTotals'
  );
  assert.ok(
    md.includes('- `valid`: 3'),
    'must retain valid own predicate count'
  );
  assert.ok(!md.includes('- `bad`'), 'must ignore non-finite predicate counts');
  assert.ok(!md.includes('- `nanVal`'), 'must ignore NaN predicate counts');
  assert.ok(
    md.includes(
      'The union and baseline inclusion rates differ. See the table.'
    ),
    'missing negative means must not be treated as equal'
  );
});

test('renderReport sorts predicateTotals deterministically by UTF-16 code units, respects Proxy get traps, and preserves real summary.json parity', () => {
  const summary = makeMinimalSummary();
  summary.graph.predicateTotals = new Proxy(
    { 'a-pred': 5, 'B-pred': 5, 'z-pred': 10 },
    {
      get(target, prop, receiver) {
        return Reflect.get(target, prop, receiver);
      },
    }
  );
  const md = renderReport(summary);
  const idxZ = md.indexOf('- `z-pred`: 10');
  const idxB = md.indexOf('- `B-pred`: 5');
  const idxA = md.indexOf('- `a-pred`: 5');
  assert.ok(
    idxZ !== -1 && idxB !== -1 && idxA !== -1,
    'all predicates must be rendered'
  );
  assert.ok(
    idxZ < idxB && idxB < idxA,
    'tied predicates must sort by deterministic UTF-16 code unit order (B before a)'
  );

  const realSummary = JSON.parse(readFileSync(SUMMARY_PATH, 'utf8'));
  const realMd = renderReport(realSummary);
  assert.ok(
    realMd.includes('# KAR Experiment 3 — blind relationship activation')
  );
  assert.ok(realMd.includes('Commit: `' + realSummary.commit + '`'));
  assert.ok(!realMd.includes('NaN') && !realMd.includes('undefined'));
});

test('rejects TypedArrays and boxed primitives and sanitizes markdown table cells', () => {
  assert.throws(() => renderReport(new Uint8Array(50_000)), TypeError);
  assert.throws(() => renderReport(new String('a'.repeat(50_000))), TypeError);
  const md = renderReport({
    methods: { 'bad|strat\nnext': { 50: { opposition: { mean: 0.5, n: 1 } } } },
    byScenario: new Uint8Array(50_000),
    activity: new String('b'.repeat(50_000)),
  });
  assert.ok(md.includes('| bad\\|strat next |'));
});
