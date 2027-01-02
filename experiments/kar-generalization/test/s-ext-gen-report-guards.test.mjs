import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import vm from 'node:vm';
import { renderReport } from '../src/report.mjs';

test('renderReport rejects non-plain/exotic/revoked summaries without unhandled rejections', async () => {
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

    const exotics = [
      null,
      undefined,
      [],
      'str',
      new Date(),
      Object.setPrototypeOf(new Error('x'), null),
      Object.setPrototypeOf(new Error('x'), Object.prototype),
      Object.setPrototypeOf(new URL('https://example.com'), null),
      Object.setPrototypeOf(new URLSearchParams('a=1'), null),
      Object.setPrototypeOf(new WeakRef({}), null),
      Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
      Object.setPrototypeOf(rejected, null),
      xrRejected,
      revoked.proxy,
    ];
    for (const bad of exotics) {
      assert.throws(() => renderReport(bad), TypeError);
    }
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('renderReport guards NaN/Infinity/-0, sparse 10M/mutLen arrays, throwing getters, Symbols, and Markdown cells', () => {
  const sparse = new Array(10_000_000);
  let lenReads = 0;
  const mutArr = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenReads += 1;
        return lenReads === 1 ? 0 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  const throwingBlock = {};
  Object.defineProperty(throwingBlock, 'label', {
    enumerable: true,
    get() {
      throw new Error('boom');
    },
  });
  const t0 = performance.now();
  const md = renderReport({
    decision: {
      label: 'NO_GO',
      oppGain: Number.NaN,
      qualGain: Number.POSITIVE_INFINITY,
      supportDrop: -0,
    },
    model: {
      provider: Symbol('prov'),
      model: Object.create(null),
      calls: -0,
      parseRate: Number.NaN,
    },
    gates: { opposition: Number.NaN, damage: -0 },
    holdout: {
      g1: {
        support: { n: 10, mean: Number.NaN },
        opposition: { n: -1, mean: 0.5 },
        qualifier: { n: 4, mean: 0.75, ci95: [0.5, 1.0] },
      },
      b0: {
        support: { n: 4, mean: 0.5, ci95: sparse },
      },
    },
    holdoutDomains: {
      'bad|domain\ninject': {
        opposition: { n: 2, mean: 0.5 },
        qualifier: throwingBlock,
      },
    },
    ablations: {
      holdout: {
        'ab|1\r\nrow': null,
      },
    },
    relationTotals: sparse,
    proof: { instance: mutArr },
  });
  const elapsed = performance.now() - t0;
  assert.ok(elapsed < 200, `expected O(1) sparse rejection, took ${elapsed}ms`);
  assert.equal(md.includes('NaN'), false);
  assert.equal(md.includes('Infinity'), false);
  assert.match(md, /bad\\\|domain inject/);
  assert.match(md, /ab\\\|1 row/);
  assert.match(md, /75\.0% \[50\.0, 100\.0\] n=4/);

  // Real summary.json renders cleanly
  const realSummary = JSON.parse(
    readFileSync(new URL('../results/summary.json', import.meta.url), 'utf8')
  );
  const realMd = renderReport(realSummary);
  assert.ok(realMd.includes('# KAR Experiment 5'));
});
