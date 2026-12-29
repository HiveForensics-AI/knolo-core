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

test('handles malformed ci95, non-finite numbers, negative zero, and missing nested sections', () => {
  const report = renderReport({
    decision: {
      label: 'CURRENT_KAR_DIRECTION_NO_GO',
      candidate: 's1',
      holdoutPass: false,
      devPass: false,
      damagePass: true,
      oppGain: Number.NaN,
      disconnectGain: Number.POSITIVE_INFINITY,
      devDGain: -0.00001,
    },
    development: {
      b0: {
        support: { mean: 0.5, ci95: [], n: 10 },
        opposition: { mean: -0.00001, ci95: [0.2], n: Number.NaN },
        qualifier: { mean: Number.POSITIVE_INFINITY, ci95: [0.1, 0.9], n: 5 },
      },
    },
    holdout: {},
    audits: {
      s1: {
        bytes: { mean: 100, median: 100, n: 1 },
        packBytes: { mean: 200, median: 200, n: 1 },
        relations: { z: 2, B: 1, a: 3 },
      },
    },
  });

  assert.equal(
    report.includes('[NaN'),
    false,
    'empty ci95 must not render [NaN, NaN]'
  );
  assert.equal(
    report.includes('NaN'),
    false,
    'non-finite metrics must not render NaN'
  );
  assert.equal(
    report.includes('Infinity'),
    false,
    'non-finite metrics must not render Infinity'
  );
  assert.equal(
    report.includes('-0.0%'),
    false,
    'negative zero must not render -0.0%'
  );
  assert.equal(
    report.includes('-0.0 points'),
    false,
    'negative zero must not render -0.0 points'
  );
  assert.ok(report.includes('S1 relation totals: B 1, a 3, z 2.'));
});

test('ignores prototype properties, honors Proxy get traps, and tolerates revoked nested Proxies', () => {
  const revokedChild = Proxy.revocable({ mean: 0.5, n: 1 }, {});
  revokedChild.revoke();

  const proto = {
    s2: { opposition: { mean: 0.99, n: 99 } },
  };
  const development = Object.create(proto);
  development.s1 = new Proxy(
    { support: { mean: 0.1, n: 1 } },
    {
      get(target, prop, receiver) {
        if (prop === 'support') return { mean: 0.75, n: 8, ci95: [0.5, 0.9] };
        return Reflect.get(target, prop, receiver);
      },
    }
  );

  const nullProtoSummary = Object.assign(Object.create(null), {
    s2Status: 'RUN',
    decision: Object.assign(Object.create(null), {
      label: 'GO_TO_KAR_SPEC',
      candidate: 's1',
    }),
    development,
    holdout: { s1: { support: revokedChild.proxy } },
    ablations: {
      'bad|name\nline': { developmentOpposition: { mean: 0.5, n: 2 } },
    },
  });

  const report = renderReport(nullProtoSummary);
  assert.ok(report.includes('| s1 | 75.0% [50.0, 90.0] n=8 |'));
  assert.equal(
    report.includes('| s2 |'),
    false,
    'inherited prototype method row must not render'
  );
  assert.ok(report.includes('| bad\\|name line |'));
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
  assert.ok(report.startsWith('# KAR Experiment 4'));
  assert.equal(report.includes('NaN'), false);
  assert.equal(report.includes('undefined'), false);
});

test('rejects boxed primitives and handles scaling overflow to Infinity safely', () => {
  assert.throws(() => renderReport(new String('a'.repeat(50_000))), TypeError);
  assert.throws(() => renderReport(new Number(1)), TypeError);
  const report = renderReport({
    decision: { label: 'TEST', oppGain: 1e308 },
    development: {
      b0: { support: { mean: 1e308, ci95: [-1e308, 1e308], n: 5 } },
    },
    ablations: new String('b'.repeat(50_000)),
  });
  assert.equal(report.includes('Infinity'), false);
});
