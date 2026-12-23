import assert from 'node:assert/strict';
import test from 'node:test';
import { renderReport } from '../src/report.mjs';

test('kar-frontier renderReport rejects exotic summaries, guards Infinity/NaN/missing blocks, and escapes table cells', () => {
  const strippedErr = Object.setPrototypeOf(new Error('x'), null);
  for (const bad of [null, undefined, [], new Date(), strippedErr]) {
    assert.throws(() => renderReport(bad), TypeError);
  }

  const md = renderReport({
    baselineDeltaToExperiment1: Number.POSITIVE_INFINITY,
    meanCueSentences: Number.NaN,
    methods: {
      'm|1\ninject': {
        opposition: { mean: Number.POSITIVE_INFINITY, n: 4 },
      },
    },
    byScenario: {
      'B|row\nx': { 'm|1\ninject': { mean: 0.5, n: 2, ci95: [0.25, 0.75] } },
    },
    graph: { meanNodes: Number.NaN },
  });

  assert.equal(md.includes('Infinity'), false);
  assert.equal(md.includes('NaN'), false);
  assert.match(md, /m\\\|1 inject/);
  assert.match(md, /B\\\|row x/);
});
