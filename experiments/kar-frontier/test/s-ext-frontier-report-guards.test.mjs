import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import vm from 'node:vm';
import { renderReport } from '../src/report.mjs';

test('kar-frontier renderReport rejects exotic/revoked summaries without unhandled rejections', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const rejected = Promise.reject(new Error('probe'));
    rejected.catch(() => {});
    const xrRejected = vm.runInNewContext(
      'const p = Promise.reject(new Error("xr")); p.catch(() => {}); Object.setPrototypeOf(p, null); p'
    );
    const revoked = Proxy.revocable({}, {});
    revoked.revoke();

    for (const bad of [
      null,
      undefined,
      [],
      new Date(),
      Object.setPrototypeOf(new Error('x'), null),
      Object.setPrototypeOf(new URL('https://example.com'), null),
      Object.setPrototypeOf(new URLSearchParams('a=1'), null),
      Object.setPrototypeOf(new WeakRef({}), null),
      Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
      Object.setPrototypeOf(rejected, null),
      xrRejected,
      revoked.proxy,
    ]) {
      assert.throws(() => renderReport(bad), TypeError);
    }
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('kar-frontier renderReport guards Infinity/NaN/-0, sparse 10M harvestLeaders/ci95, Symbols, and table cells', () => {
  const sparse = new Array(10_000_000);
  const t0 = performance.now();
  const md = renderReport({
    commit: Symbol('c'),
    baselineDeltaToExperiment1: Number.POSITIVE_INFINITY,
    meanCueSentences: Number.NaN,
    harvestLeaders: sparse,
    methods: {
      'm|1\ninject': {
        opposition: { mean: Number.POSITIVE_INFINITY, n: 4 },
        qualifier: { mean: -0, n: Number.NaN, ci95: sparse },
      },
    },
    byScenario: {
      'B|row\nx': { 'm|1\ninject': { mean: 0.5, n: 2, ci95: [0.25, 0.75] } },
    },
    graph: { meanNodes: Number.NaN },
  });
  assert.ok(performance.now() - t0 < 200);
  assert.equal(md.includes('Infinity'), false);
  assert.equal(md.includes('NaN'), false);
  assert.match(md, /m\\\|1 inject/);
  assert.match(md, /B\\\|row x/);

  const realSummary = JSON.parse(
    readFileSync(new URL('../results/summary.json', import.meta.url), 'utf8')
  );
  const realMd = renderReport(realSummary);
  assert.ok(realMd.includes('# KAR Experiment 2'));
});
