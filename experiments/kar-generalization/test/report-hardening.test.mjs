import assert from 'node:assert/strict';
import test from 'node:test';
import { renderReport } from '../src/report.mjs';

function makeValidSummary() {
  return {
    seed: 42,
    holdoutSeed: 99,
    counts: { holdout: 10, development: 5 },
    decision: {
      label: 'GO_TO_KAR_SPEC',
      gatesOk: true,
      oppGain: 0.25,
      qualGain: 0.15,
      supportDrop: 0.0,
    },
    model: {
      available: true,
      provider: 'ollama',
      model: 'llama3.1:latest',
      digest: 'abc123',
      temperature: 0,
      promptDigest: 'def456',
      compiler: 'kar-generalization-g1-1',
      calls: 10,
      cacheHits: 8,
      failures: 0,
      attempted: 10,
      parseRate: 0,
    },
    gates: {
      opposition: 0.7,
      qualifier: 0.6,
      supportDrop: 0.05,
      damage: 0.1,
      lexiconControl: 0.2,
      parseFailure: 0.1,
    },
    holdout: {
      g1: {
        support: { mean: 0.9, n: 10, ci95: [0.85, 0.95] },
        opposition: { mean: 0.8, n: 10, ci95: [0.7, 0.9] },
        qualifier: { mean: 0.75, n: 10, ci95: [0.65, 0.85] },
      },
    },
    development: {},
    ablations: {
      holdout: {
        'no-alias': {
          opposition: { mean: 0.5, n: 10 },
          qualifier: { mean: 0.4, n: 10 },
          support: { mean: 0.9, n: 10 },
        },
      },
    },
    holdoutDomains: {
      lodging: {
        opposition: { mean: 0.8, n: 4 },
        qualifier: { mean: 0.75, n: 4 },
      },
    },
    damage: {
      unrequestedOpposition: { mean: 0.02, n: 10 },
      unrequestedQualifier: { mean: 0.01, n: 10 },
      actionOnlyOpposition: { mean: 0.3, n: 10 },
      actionOnlyQualifier: { mean: 0.2, n: 10 },
      poolGrowth: { mean: 1.5, n: 10 },
    },
    audits: {
      l0: {
        claims: { mean: 4, n: 10 },
        edges: { mean: 2, n: 10 },
        aliasSlots: { mean: 6, n: 10 },
        bytes: { mean: 512, n: 10, median: 500 },
        buildMs: { mean: 1.2, n: 10 },
      },
      g1: {
        claims: { mean: 5, n: 10 },
        edges: { mean: 3, n: 10 },
        aliasSlots: { mean: 12, n: 10 },
        bytes: { mean: 1024, n: 10, median: 1000 },
        buildMs: { mean: 2.5, n: 10 },
      },
    },
    relationTotals: [{ relation: 'prohibits', count: 12 }],
    proof: {
      instance: 'inst-1',
      first: 'r1',
      second: 'r1',
      reloaded: 'r1',
      identical: true,
      canonicalBytes: 1024,
    },
    determinism: { runs: 5, mismatches: 0 },
  };
}

test('renderReport rejects non-object and revoked Proxy summary inputs', () => {
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();

  assert.throws(() => renderReport(null), TypeError);
  assert.throws(() => renderReport(undefined), TypeError);
  assert.throws(() => renderReport('summary'), TypeError);
  assert.throws(() => renderReport([]), TypeError);
  assert.throws(() => renderReport(revoked.proxy), TypeError);
});

test('renderReport never emits NaN/Infinity or misreports null gains as 0.0 points', () => {
  const summary = {
    decision: {
      label: 'INCONCLUSIVE',
      gatesOk: false,
      oppGain: null,
      qualGain: Number.NaN,
      supportDrop: Number.POSITIVE_INFINITY,
    },
    model: {
      available: false,
      parseRate: Number.MAX_VALUE,
    },
    gates: {
      opposition: undefined,
      qualifier: Number.NaN,
      supportDrop: null,
      damage: Number.POSITIVE_INFINITY,
      lexiconControl: 'bad',
      parseFailure: undefined,
    },
    holdout: {
      g1: {
        support: { mean: Number.NaN, n: 10, ci95: [Number.NaN, 0.9] },
        opposition: { mean: Number.POSITIVE_INFINITY, n: 10 },
        qualifier: { mean: 'not-a-number', n: 10 },
      },
    },
    damage: {
      poolGrowth: { mean: Number.NaN, n: 5 },
    },
    audits: {
      g1: { bytes: { mean: Number.NaN, n: 5, median: Number.NaN } },
    },
  };

  const md = renderReport(summary);
  assert.equal(md.includes('NaN'), false, 'Report must never contain NaN');
  assert.equal(
    md.includes('Infinity'),
    false,
    'Report must never contain Infinity'
  );
  assert.equal(
    md.includes('undefined'),
    false,
    'Report must never print literal undefined'
  );
  assert.equal(
    md.includes(
      'Holdout opposition gain of G1 over the better of B0 and L0: n/a.'
    ),
    true
  );
  assert.equal(md.includes('Holdout qualifier gain: n/a.'), true);
  assert.equal(md.includes('Support drop versus holdout B0: n/a.'), true);
});

test('renderReport guards nested revoked Proxies, prototype leakage, and markdown cell injection', () => {
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();

  const summary = makeValidSummary();
  summary.ablations = {
    holdout: {
      'bad|row\ninjected': {
        opposition: { mean: 0.5, n: 4 },
        qualifier: revoked.proxy,
        support: { mean: -0, n: 4 },
      },
    },
  };
  summary.relationTotals = [
    { relation: 'prohibits', count: 5 },
    revoked.proxy,
    null,
    { relation: 'qualifies', count: Number.NaN },
  ];
  summary.decision = Object.create({
    label: 'GO_TO_KAR_SPEC',
    gatesOk: true,
    oppGain: 0.99,
  });

  const md = renderReport(summary);
  assert.equal(md.includes('**INCONCLUSIVE**'), true);
  assert.equal(
    md.includes('bad|row\ninjected'),
    false,
    'Raw pipe/newline must be sanitized in table cell'
  );
  assert.equal(
    md.includes('-0.0%'),
    false,
    'Negative zero must render as 0.0%'
  );
  assert.equal(md.includes('G1 relation totals: prohibits 5.'), true);

  // Valid summary renders cleanly with finite values
  const validMd = renderReport(makeValidSummary());
  assert.equal(validMd.includes('**GO_TO_KAR_SPEC**'), true);
  assert.equal(validMd.includes('25.0 points'), true);
});
