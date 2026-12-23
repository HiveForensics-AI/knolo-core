import assert from 'node:assert/strict';
import test from 'node:test';
import { renderReport } from '../src/report.mjs';

test('kar-semantics renderReport rejects exotic summaries, prevents empty-ci95 NaN bug, and escapes Markdown cells', () => {
  const strippedErr = Object.setPrototypeOf(new Error('x'), null);
  for (const bad of [null, undefined, [], new Date(), strippedErr]) {
    assert.throws(() => renderReport(bad), TypeError);
  }

  const md = renderReport({
    decision: { label: 'NO_GO', oppGain: Number.NaN, disconnectGain: Number.POSITIVE_INFINITY },
    holdout: {
      s1: {
        support: { mean: 0.8, n: 10, ci95: [] },
        opposition: { mean: 0.5, n: 5, ci95: [0.2, 0.8] },
      },
    },
    ablations: {
      'bad|row\ninject': { developmentOpposition: { mean: 0.5, n: 2, ci95: [] } },
    },
  });

  assert.equal(md.includes('NaN'), false);
  assert.equal(md.includes('Infinity'), false);
  assert.match(md, /80\.0% n=10/);
  assert.match(md, /50\.0% \[20\.0, 80\.0\] n=5/);
  assert.match(md, /bad\\\|row inject/);
});
