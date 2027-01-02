import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { renderReport } from '../src/report.mjs';

function makeMinimalSummary(overrides = {}) {
  return {
    commit: 'abc1234',
    seed: 42,
    generator: 'v1',
    instanceCount: 10,
    perScenario: 2,
    primaryK: 5,
    primaryDepth: 50,
    parityMismatches: 0,
    determinismMismatches: 0,
    gates: {
      primaryK: 5,
      primaryDepth: 50,
      ceilingFeasibleN: 8,
      lexicalFeasibleN: 4,
      greedyComparable: 8,
      greedyMissRate: 0.125,
      greedyMsr: { mean: 1.0, median: 1.0, n: 8, ci95: [1.0, 1.0] },
    },
    decision: {
      label: 'PROMISING BUT BLOCKED',
      recommendation: 'run another research experiment',
      reason: 'discovery blocked',
      cleanNegative: true,
    },
    ...overrides,
  };
}

test('renderReport rejects non-plain and exotic summary/gates/decision objects including WeakRef, FinalizationRegistry, rejected Promise, and revoked Proxy', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const rev = Proxy.revocable({}, {});
    rev.revoke();
    const rejected = Promise.reject(new Error('nope'));
    rejected.catch(() => {});
    const strippedRej = Object.setPrototypeOf(rejected, null);
    const strippedErr = Object.setPrototypeOf(new Error('boom'), null);
    const strippedWr = Object.setPrototypeOf(new WeakRef({}), null);
    const strippedFr = Object.setPrototypeOf(
      new FinalizationRegistry(() => {}),
      null
    );
    const globalRe = /foo/g;
    globalRe.lastIndex = 7;

    for (const bad of [
      null,
      [],
      new Date(),
      new Map(),
      new Set(),
      strippedErr,
      strippedWr,
      strippedFr,
      strippedRej,
      Object.setPrototypeOf(new URL('https://example.com'), null),
      Object.setPrototypeOf(new URL('https://example.com'), Object.prototype),
      Object.setPrototypeOf(new URLSearchParams('a=1'), null),
      rev.proxy,
      globalRe,
    ]) {
      assert.throws(() => renderReport(bad), TypeError);
      assert.throws(
        () => renderReport(makeMinimalSummary({ gates: bad })),
        TypeError
      );
      assert.throws(
        () => renderReport(makeMinimalSummary({ decision: bad })),
        TypeError
      );
    }
    assert.equal(globalRe.lastIndex, 7);

    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('renderReport guards non-finite metrics, -0, truncated/sparse/revoked ci95, throwing getters, and Markdown cell injection', () => {
  const revArr = Proxy.revocable([], {});
  revArr.revoke();
  const hugeSparse = new Array(10_000_000);
  const negZeroLen = new Proxy([0.1, 0.2], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  const summary = makeMinimalSummary({
    byScenario: {
      'A|injected\nrow': {
        ceiling: {
          B0: {
            dual: { mean: Number.POSITIVE_INFINITY, n: 2, ci95: [] },
            oc: { mean: Number.NaN, n: 2, ci95: [0.1] },
          },
          ORACLE: {
            dual: { mean: 0.75, n: 2, ci95: hugeSparse },
            oc: { mean: -0, n: 2, ci95: revArr.proxy },
          },
        },
        lexical: {
          ORACLE: { dual: { mean: 0.5, n: 2, ci95: negZeroLen } },
        },
        dual: {},
        recall: {},
      },
    },
    latency: {
      buildMs: {
        p50: 1.25,
        p95: undefined,
        max: Number.POSITIVE_INFINITY,
        n: 3,
      },
    },
    strongerSignal: {
      n: 1,
      adversarialN: 2,
      b0Support: Number.POSITIVE_INFINITY,
      oracleSupport: 1,
      b0Size: Number.NaN,
      oracleSize: 2,
      b0Redundancy: -0,
      oracleRedundancy: 0.1,
    },
    gates: {
      primaryK: 5,
      primaryDepth: 50,
      ceilingFeasibleN: 8,
      lexicalFeasibleN: 4,
      greedyComparable: 8,
      greedyMissRate: Number.POSITIVE_INFINITY,
      greedyMsr: {
        mean: Number.NaN,
        median: -0,
        n: 8,
        ci95: [],
      },
    },
    determinism: hugeSparse,
  });
  const md = renderReport(summary);
  assert.ok(md.includes('A\\|injected row'));
  assert.ok(!md.includes('Infinity'));
  assert.ok(!md.includes('NaN'));
  assert.ok(!md.includes('-0.0'));
  assert.ok(md.includes('p50 1.25 ms, p95 n/a ms, max n/a ms (n=3)'));
});

test('renderReport renders committed kar-theory results/summary.json cleanly', () => {
  const realSummary = JSON.parse(
    readFileSync(
      path.join(import.meta.dirname, '../results/summary.json'),
      'utf8'
    )
  );
  const md = renderReport(realSummary);
  assert.equal(md.includes('NaN'), false);
  assert.equal(md.includes('Infinity'), false);
  assert.match(md, /# KAR theory validation/);
  assert.match(md, /## Final recommendation/);
});

test('renderReport guards planExample safeJsonInline against sparse 10M arrays, exotics, stripped URLs, cycles, and -0 in O(1)', () => {
  const hugeSparse = new Array(10_000_000);
  const strippedUrl = Object.setPrototypeOf(
    new URL('https://example.com'),
    null
  );
  const cyc = {};
  cyc.self = cyc;
  const start = performance.now();
  const md = renderReport(
    makeMinimalSummary({
      planExample: {
        generate: hugeSparse,
        rescore: strippedUrl,
        expand: { negZero: -0, cyc },
      },
    })
  );
  const elapsed = performance.now() - start;
  assert.ok(elapsed < 500, `expected fast O(1) guard, got ${elapsed}ms`);
  assert.ok(md.length < 100_000, `unexpected report size ${md.length}`);
  assert.ok(md.includes('generate=[]'));
  assert.ok(md.includes('rescore=[]'));
  assert.ok(md.includes('expand={}'));
});

test('renderReport prevents 1e308 Infinity overflow, -0.0/-0.00 formatting, and TOCTOU double-reads on ceiling.B0/ORACLE', () => {
  let b0Reads = 0;
  let oracleReads = 0;
  const ceiling = {
    get B0() {
      b0Reads += 1;
      return {
        dual: { mean: 1e308, n: 5, ci95: [1e308, 1e308] },
        oc: { mean: -0.0001, n: 5, ci95: [-0.0001, 0.5] },
      };
    },
    get ORACLE() {
      oracleReads += 1;
      return {
        dual: { mean: 0.5, n: 5, ci95: [1e308, 1e308] },
        oc: { mean: -0.0001, n: 5 },
      };
    },
  };
  const md = renderReport(
    makeMinimalSummary({
      byScenario: {
        S1: { ceiling, lexical: {}, dual: {}, recall: {} },
      },
      strongerSignal: {
        n: 1,
        adversarialN: 2,
        b0Support: 1e308,
        oracleSupport: -0.0001,
        b0Size: -0.0001,
        oracleSize: 2,
        b0Redundancy: -0.00001,
        oracleRedundancy: 0.1,
      },
      latency: {
        buildMs: { p50: -0.0001, p95: -0.0001, max: 1.0, n: 2 },
      },
    })
  );
  assert.equal(b0Reads, 1);
  assert.equal(oracleReads, 1);
  assert.equal(md.includes('Infinity'), false);
  assert.equal(md.includes('NaN'), false);
  assert.equal(md.includes('-0.0'), false);
  assert.match(md, /0\.0% \[0\.0%, 50\.0%\] \(n=5\)/);
  assert.match(md, /p50 0\.00 ms, p95 0\.00 ms, max 1\.00 ms \(n=2\)/);
});
