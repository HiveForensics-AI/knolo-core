import assert from 'node:assert/strict';
import test from 'node:test';
import { renderReport } from '../src/report.mjs';

test('renderReport rejects non-plain/exotic summaries, avoids NaN/Infinity output, and escapes Markdown table cells', () => {
  const strippedErr = Object.setPrototypeOf(new Error('x'), null);
  for (const bad of [null, undefined, [], 'str', new Date(), strippedErr]) {
    assert.throws(() => renderReport(bad), TypeError);
  }

  const md = renderReport({
    decision: { label: 'NO_GO', oppGain: Number.NaN, qualGain: Number.POSITIVE_INFINITY },
    model: { parseRate: Number.NaN },
    gates: { opposition: Number.NaN },
    holdout: {
      g1: {
        support: { n: 10, mean: Number.NaN },
        opposition: { n: -1, mean: 0.5 },
        qualifier: { n: 4, mean: 0.75, ci95: [0.5, 1.0] },
      },
    },
    holdoutDomains: {
      'bad|domain\ninject': {
        opposition: { n: 2, mean: 0.5 },
        qualifier: null,
      },
    },
    ablations: {
      holdout: {
        'ab|1\r\nrow': null,
      },
    },
  });

  assert.equal(md.includes('NaN'), false);
  assert.equal(md.includes('Infinity'), false);
  assert.match(md, /bad\\\|domain inject/);
  assert.match(md, /ab\\\|1 row/);
  assert.match(md, /75\.0% \[50\.0, 100\.0\] n=4/);
});
