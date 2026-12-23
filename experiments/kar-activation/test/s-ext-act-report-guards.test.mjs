import assert from 'node:assert/strict';
import test from 'node:test';
import { renderReport } from '../src/report.mjs';

test('kar-activation renderReport rejects exotic summaries, guards Infinity/NaN, and escapes table cells', () => {
  const strippedErr = Object.setPrototypeOf(new Error('x'), null);
  for (const bad of [null, undefined, [], new Date(), strippedErr]) {
    assert.throws(() => renderReport(bad), TypeError);
  }

  const md = renderReport({
    baselineDeltaToExperiment1: Number.POSITIVE_INFINITY,
    methods: {
      'm|1\ninject': {
        50: { opposition: { mean: Number.POSITIVE_INFINITY, n: 5, ci95: [0, 1] } },
      },
    },
    byScenario: {
      'S|1\nrow': { 'm|1\ninject': { mean: 0.5, n: 2, ci95: [0.1, 0.9] } },
    },
    graph: {
      meanNodes: Number.NaN,
      predicateTotals: { b: 2, A: 2 },
    },
  });

  assert.equal(md.includes('Infinity'), false);
  assert.equal(md.includes('NaN'), false);
  assert.match(md, /m\\\|1 inject/);
  assert.match(md, /S\\\|1 row/);
  assert.ok(md.indexOf('`A`: 2') < md.indexOf('`b`: 2'));
});
