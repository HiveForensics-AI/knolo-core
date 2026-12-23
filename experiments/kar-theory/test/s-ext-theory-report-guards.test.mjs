import test from 'node:test';
import assert from 'node:assert/strict';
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

test('renderReport rejects non-plain and exotic summary/gates/decision objects', () => {
  const strippedErr = new Error('boom');
  Object.setPrototypeOf(strippedErr, null);
  assert.throws(() => renderReport(null), TypeError);
  assert.throws(() => renderReport([]), TypeError);
  assert.throws(() => renderReport(strippedErr), TypeError);
  assert.throws(() => renderReport(makeMinimalSummary({ gates: strippedErr })), TypeError);
  assert.throws(() => renderReport(makeMinimalSummary({ decision: new Date() })), TypeError);
});

test('renderReport guards non-finite metrics, truncated ci95 arrays, missing latency bounds, and Markdown cell injection', () => {
  const summary = makeMinimalSummary({
    byScenario: {
      'A|injected\nrow': {
        ceiling: {
          B0: { dual: { mean: Number.POSITIVE_INFINITY, n: 2, ci95: [] }, oc: { mean: Number.NaN, n: 2, ci95: [0.1] } },
          ORACLE: { dual: { mean: 0.75, n: 2, ci95: [0.5] }, oc: { mean: 0.5, n: 2, ci95: [0.2, null] } },
        },
        lexical: {},
        dual: {},
        recall: {},
      },
    },
    latency: {
      buildMs: { p50: 1.25, p95: undefined, max: Number.POSITIVE_INFINITY, n: 3 },
    },
    strongerSignal: {
      n: 1,
      adversarialN: 2,
      b0Support: Number.POSITIVE_INFINITY,
      oracleSupport: 1,
      b0Size: Number.NaN,
      oracleSize: 2,
      b0Redundancy: undefined,
      oracleRedundancy: 0.1,
    },
    gates: {
      primaryK: 5,
      primaryDepth: 50,
      ceilingFeasibleN: 8,
      lexicalFeasibleN: 4,
      greedyComparable: 8,
      greedyMissRate: Number.POSITIVE_INFINITY,
      greedyMsr: { mean: Number.NaN, median: Number.POSITIVE_INFINITY, n: 8, ci95: [] },
    },
  });
  const md = renderReport(summary);
  assert.ok(md.includes('A\\|injected row'), 'pipe and newline should be escaped in scenario table');
  assert.ok(!md.includes('Infinity'), 'Infinity must not leak into report');
  assert.ok(!md.includes('NaN'), 'NaN must not leak into report');
  assert.ok(md.includes('p50 1.25 ms, p95 n/a ms, max n/a ms (n=3)'));
});
