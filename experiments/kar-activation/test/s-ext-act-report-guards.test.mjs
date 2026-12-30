import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import vm from 'node:vm';
import { renderReport } from '../src/report.mjs';

test('kar-activation renderReport rejects exotic/revoked summaries without unhandled rejections', async () => {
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

test('kar-activation renderReport guards Infinity/NaN/-0, sparse 10M ci95, Symbols, throwing getters, and table cells', () => {
  const sparse = new Array(10_000_000);
  const throwingStat = {};
  Object.defineProperty(throwingStat, 'mean', {
    enumerable: true,
    get() {
      throw new Error('boom');
    },
  });
  const t0 = performance.now();
  const md = renderReport({
    commit: Symbol('c'),
    seed: Object.create(null),
    baselineDeltaToExperiment1: Number.POSITIVE_INFINITY,
    methods: {
      'm|1\ninject': {
        50: {
          opposition: {
            mean: Number.POSITIVE_INFINITY,
            n: Number.NaN,
            ci95: [0, 1],
          },
          qualifier: { mean: 0.5, n: -0, ci95: sparse },
          support: throwingStat,
        },
      },
    },
    byScenario: {
      'S|1\nrow': { 'm|1\ninject': { mean: 0.5, n: 2, ci95: [0.1, 0.9] } },
    },
    graph: {
      meanNodes: Number.NaN,
      predicateTotals: {
        b: 2,
        A: 2,
        sym: Symbol('s'),
        inf: Number.POSITIVE_INFINITY,
      },
    },
  });
  assert.ok(performance.now() - t0 < 200);
  assert.equal(md.includes('Infinity'), false);
  assert.equal(md.includes('NaN'), false);
  assert.match(md, /m\\\|1 inject/);
  assert.match(md, /S\\\|1 row/);
  assert.ok(md.indexOf('`A`: 2') < md.indexOf('`b`: 2'));

  const realSummary = JSON.parse(
    readFileSync(new URL('../results/summary.json', import.meta.url), 'utf8')
  );
  const realMd = renderReport(realSummary);
  assert.ok(realMd.includes('# KAR Experiment 3'));
});
