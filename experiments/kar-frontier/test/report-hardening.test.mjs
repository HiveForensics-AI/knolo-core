import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { renderReport } from '../src/report.mjs';

test('top-level validation rejects null, primitives, arrays, and revoked Proxies', () => {
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();

  assert.throws(() => renderReport(null), TypeError);
  assert.throws(() => renderReport(undefined), TypeError);
  assert.throws(() => renderReport('summary'), TypeError);
  assert.throws(() => renderReport(42), TypeError);
  assert.throws(() => renderReport([]), TypeError);
  assert.throws(() => renderReport(revoked.proxy), TypeError);
});

test('handles non-finite/non-numeric pct values, missing scenario rows, and missing optional fields', () => {
  const report = renderReport({
    commit: 'abc123',
    seed: 1,
    generator: 'gen',
    frontierVersion: 'v1',
    instanceCount: 10,
    perScenario: 2,
    baselineDeltaToExperiment1: undefined,
    meanCueSentences: Number.NaN,
    methods: {
      baseline: {
        opposition: { mean: Number.POSITIVE_INFINITY, ci95: [], n: 10 },
        qualifier: { mean: 'not-a-number', ci95: [0.1, 0.2], n: 5 },
        support: { mean: true, ci95: [0.1], n: 5 },
      },
      union: {
        opposition: { mean: -0.00001, ci95: [0.0, 0.1], n: 10 },
      },
    },
    byScenario: {
      A: { baseline: { mean: 0.5, n: 2 } },
      B: { union: { mean: 0.8, n: 2 } },
    },
    graph: {
      packs: 10,
      packsWithGraph: 10,
      queriesChanged: 0,
      meanNodes: undefined,
      meanEdges: Number.POSITIVE_INFINITY,
    },
    negative: {},
    decision: { label: 'HOLD', prose: 'None' },
  });

  assert.equal(
    report.includes('Infinity'),
    false,
    'Infinity must not appear in rendered report'
  );
  assert.equal(
    report.includes('NaN'),
    false,
    'NaN must not appear in rendered report'
  );
  assert.equal(
    report.includes('100.0%'),
    false,
    'boolean true must not coerce to 100.0%'
  );
  assert.equal(
    report.includes('-0.0%'),
    false,
    'negative zero must not render -0.0%'
  );
});

test('ignores prototype properties, honors Proxy get traps, and tolerates revoked nested Proxies', () => {
  const revokedEntry = Proxy.revocable({ term: 'x', instances: 1 }, {});
  revokedEntry.revoke();

  const methodsProto = {
    ghost: { opposition: { mean: 0.99, n: 9 } },
  };
  const methods = Object.create(methodsProto);
  methods.baseline = new Proxy(
    { opposition: { mean: 0.1, n: 1 } },
    {
      get(target, prop, receiver) {
        if (prop === 'opposition')
          return { mean: 0.5, n: 4, ci95: [0.25, 0.75] };
        return Reflect.get(target, prop, receiver);
      },
    }
  );
  methods['bad|col\nname'] = { opposition: { mean: 0.25, n: 2 } };

  const nullProtoSummary = Object.assign(Object.create(null), {
    methods,
    byScenario: Object.create(null),
    harvestLeaders: [null, revokedEntry.proxy, { term: 'alpha', instances: 3 }],
  });

  const report = renderReport(nullProtoSummary);
  assert.ok(report.includes('| baseline | 50.0% [25.0%, 75.0%] (n=4) |'));
  assert.equal(
    report.includes('| ghost |'),
    false,
    'inherited prototype method must not render'
  );
  assert.ok(report.includes('| bad\\|col name |'));
  assert.ok(report.includes('- `alpha` in 3 instances'));
});

test('renders real results/summary.json cleanly without NaN or undefined', () => {
  const summaryPath = path.join(
    import.meta.dirname,
    '..',
    'results',
    'summary.json'
  );
  const summary = JSON.parse(readFileSync(summaryPath, 'utf8'));
  const report = renderReport(summary);
  assert.ok(report.startsWith('# KAR Experiment 2'));
  assert.equal(report.includes('NaN'), false);
  assert.equal(report.includes('undefined'), false);
});

test('rejects boxed primitives, guards percent scaling overflow, and snapshots scenario rows once', () => {
  assert.throws(() => renderReport(new String('a'.repeat(50_000))), TypeError);
  let baselineReads = 0;
  const rowA = {};
  Object.defineProperty(rowA, 'baseline', {
    enumerable: true,
    get() {
      baselineReads += 1;
      return { mean: 0.2, n: 10 };
    },
  });
  Object.defineProperty(rowA, 'union', {
    enumerable: true,
    value: { mean: 0.8, n: 10 },
  });
  const report = renderReport({
    methods: { baseline: { opposition: { mean: 1e308, n: 1 } } },
    byScenario: { A: rowA },
    harvestLeaders: [],
    graph: new String('b'.repeat(50_000)),
  });
  assert.equal(report.includes('Infinity'), false);
  // reading() snapshots rowA.baseline once; scenario table reads once
  assert.ok(baselineReads <= 2, `expected <=2 reads, got ${baselineReads}`);
});
