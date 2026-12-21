import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { renderReport } from '../src/report.mjs';

function makeValidSummary(overrides = {}) {
  const m = (mean, lo = mean, hi = mean, n = 60) => ({
    n,
    mean,
    ci95: [lo, hi],
  });
  return {
    seed: 20261012,
    holdoutSeed: 20261013,
    decision: {
      label: 'PASS',
      gatesOk: true,
      oppGain: 0.25,
      qualGain: 0.15,
      supportDrop: 0.01,
    },
    model: {
      available: true,
      provider: 'ollama',
      model: 'llama3.1',
      digest: 'abc123',
      temperature: 0,
      promptDigest: 'sha256-prompt',
      compiler: 'g1-v1',
      calls: 100,
      cacheHits: 400,
      failures: 2,
      attempted: 100,
      parseRate: 0.02,
    },
    gates: {
      opposition: 0.85,
      qualifier: 0.8,
      supportDrop: 0.05,
      damage: 0.1,
      lexiconControl: 0.15,
      parseFailure: 0.2,
    },
    counts: {
      holdout: 60,
      development: 36,
      negative: 100,
      negativeCorpus: 500,
    },
    holdout: {
      b0: {
        support: m(1),
        opposition: m(0.1, 0.05, 0.15),
        qualifier: m(0.2, 0.1, 0.3),
      },
      l0: {
        support: m(1),
        opposition: m(0.12, 0.06, 0.18),
        qualifier: m(0.22, 0.12, 0.32),
      },
      g1: {
        support: m(0.99, 0.96, 1),
        opposition: m(0.9, 0.84, 0.96),
        qualifier: m(0.85, 0.78, 0.92),
      },
      oracle: { support: m(1), opposition: m(1), qualifier: m(1) },
    },
    development: {
      b0: {
        support: m(1, 1, 1, 36),
        opposition: m(0, 0, 0, 36),
        qualifier: m(0, 0, 0, 36),
      },
      l0: {
        support: m(1, 1, 1, 36),
        opposition: m(0, 0, 0, 36),
        qualifier: m(0, 0, 0, 36),
      },
      g1: {
        support: m(1, 1, 1, 36),
        opposition: m(0.88, 0.8, 0.96, 36),
        qualifier: m(0.82, 0.72, 0.92, 36),
      },
      oracle: {
        support: m(1, 1, 1, 36),
        opposition: m(1, 1, 1, 36),
        qualifier: m(1, 1, 1, 36),
      },
    },
    holdoutDomains: {
      lodging: {
        opposition: m(0.9, 0.8, 1, 20),
        qualifier: m(0.85, 0.7, 1, 20),
      },
      'software-access': {
        opposition: m(0.9, 0.8, 1, 20),
        qualifier: m(0.85, 0.7, 1, 20),
      },
    },
    ablations: {
      holdout: {
        full: { support: m(0.99), opposition: m(0.9), qualifier: m(0.85) },
        'action-only': {
          support: m(0.99),
          opposition: m(0.5),
          qualifier: m(0.4),
        },
      },
    },
    damage: {
      baselineOpposition: m(0.02, 0, 0.04, 100),
      baselineQualifier: m(0.01, 0, 0.03, 100),
      g1Opposition: m(0.03, 0, 0.06, 100),
      g1Qualifier: m(0.02, 0, 0.05, 100),
      opposition: m(0.01, 0, 0.03, 100),
      qualifier: m(0.01, 0, 0.03, 100),
      actionOnlyOpposition: m(0.15, 0.1, 0.2, 100),
      actionOnlyQualifier: m(0.12, 0.08, 0.16, 100),
      poolGrowth: { n: 100, mean: 1.25 },
    },
    audits: {
      l0: {
        claims: { n: 10, mean: 5 },
        edges: { n: 10, mean: 12 },
        aliasSlots: { n: 10, mean: 100 },
        bytes: { n: 10, mean: 2048 },
        buildMs: { n: 10, mean: 1.5 },
      },
      g1: {
        claims: { n: 10, mean: 6 },
        edges: { n: 10, mean: 14 },
        aliasSlots: { n: 10, mean: 80 },
        bytes: { n: 10, mean: 3072, median: 3000 },
        buildMs: { n: 10, mean: 2.5 },
      },
    },
    relationTotals: [
      { relation: 'equivalent', count: 50 },
      { relation: 'prohibits', count: 30 },
    ],
    proof: {
      instance: 'D-00',
      first: 'sha256-aaa',
      second: 'sha256-aaa',
      reloaded: 'sha256-aaa',
      identical: true,
      canonicalBytes: 1111,
    },
    determinism: {
      runs: 200,
      mismatches: 0,
    },
    ...overrides,
  };
}

test('renderReport preserves exact origin/main sections, Negative control schema, and ablation legend', () => {
  const md = renderReport(makeValidSummary());
  assert.ok(md.includes('**PASS**'));
  assert.ok(
    md.includes(
      '- Support recall drops no more than 5 points versus holdout B0'
    )
  );
  assert.ok(
    md.includes(
      '`full` is the candidate. `action-only` drops the entity requirement. `entity-only` drops the action requirement. `surface-only` ignores paraphrase aliases and uses the words copied from the passage. `siblings` adds other claims that share a concept id. `no-lexical-union` omits the lexical pool.'
    )
  );
  assert.ok(md.includes('## Negative control'));
  assert.ok(md.includes('Instances n=100. Corpus size 500.'));
  assert.ok(
    md.includes('| Baseline opposition inclusion | 2.0% [0.0, 4.0] n=100 |')
  );
  assert.ok(
    md.includes('| Baseline qualifier inclusion | 1.0% [0.0, 3.0] n=100 |')
  );
  assert.ok(md.includes('| G1 opposition inclusion | 3.0% [0.0, 6.0] n=100 |'));
  assert.ok(md.includes('| G1 qualifier inclusion | 2.0% [0.0, 5.0] n=100 |'));
  assert.ok(md.includes('| G1 opposition damage | 1.0% [0.0, 3.0] n=100 |'));
  assert.ok(md.includes('| G1 qualifier damage | 1.0% [0.0, 3.0] n=100 |'));
  assert.ok(
    md.includes('| Action-only opposition damage | 15.0% [10.0, 20.0] n=100 |')
  );
  assert.ok(
    md.includes('| Action-only qualifier damage | 12.0% [8.0, 16.0] n=100 |')
  );
  assert.ok(md.includes('| Pool growth at 50 | 1.25 n=100 |'));
  assert.ok(!md.includes('unrequestedOpposition'));
  assert.ok(!md.includes('## Damage on the holdout'));
});

test('renderReport escapes backslash-pipe bypasses, HTML/Markdown injection in decision.label, and line separators', () => {
  const summary = makeValidSummary({
    decision: {
      label: 'FAIL<script>*x*_y_`z`[a](b)\\|c\u2028d\u2029e',
      gatesOk: false,
    },
    holdoutDomains: {
      'a\\|b<img src=x>': {
        opposition: { n: 10, mean: 0.5, ci95: [0.4, 0.6] },
        qualifier: { n: 10, mean: 0.5, ci95: [0.4, 0.6] },
      },
    },
  });
  const md = renderReport(summary);
  assert.ok(
    md.includes(
      '**FAIL&lt;script&gt;\\*x\\*\\_y\\_\\`z\\`\\[a\\](b)\\\\\\|c d e**'
    )
  );
  assert.ok(md.includes('| a\\\\\\|b&lt;img src=x&gt; |'));
  assert.ok(!md.includes('<script>'));
  assert.ok(!md.includes('<img'));

  // GO_TO_KAR_SPEC still triggers positive prose despite display escaping
  const goMd = renderReport(
    makeValidSummary({ decision: { label: 'GO_TO_KAR_SPEC', gatesOk: true } })
  );
  assert.ok(
    goMd.includes('Yes. The frozen artifact supported deterministic retrieval')
  );
  assert.ok(goMd.includes('The unseen-wording gates passed.'));
});

test('renderReport eliminates -0.0 rounding, validates ci95, fmtCount, gates, and prevents double-reads', () => {
  let mismatchReads = 0;
  const determinism = { runs: 100 };
  Object.defineProperty(determinism, 'mismatches', {
    enumerable: true,
    get() {
      mismatchReads += 1;
      return mismatchReads === 1 ? 0 : 99;
    },
  });

  let b0Reads = 0;
  const holdout = {};
  Object.defineProperty(holdout, 'b0', {
    enumerable: true,
    get() {
      b0Reads += 1;
      return {
        support: { n: 10, mean: -0.00001, ci95: [-0.00001, 0.00001] },
        opposition: { n: 10, mean: 0.5, ci95: [0.1, 0.2, 0.3] }, // length !== 2 -> omit ci95
        qualifier: { n: 10, mean: 0.5, ci95: [0.8, 0.2] }, // lo > hi -> omit ci95
      };
    },
  });

  const relationTotals = [
    { relation: 'ok1', count: 5 },
    { relation: 'badNeg', count: -1 },
    { relation: 'badFloat', count: 1.5 },
    { relation: 'ok2', count: 7 },
  ];
  Object.defineProperty(relationTotals, 1, {
    enumerable: true,
    get() {
      throw new Error('getter-boom');
    },
  });

  const md = renderReport(
    makeValidSummary({
      determinism,
      holdout,
      relationTotals,
      counts: {
        holdout: -5,
        development: Number.NaN,
        negative: 1.5,
        negativeCorpus: 'bad',
      },
      gates: {
        opposition: -0.1,
        qualifier: 1.5,
        supportDrop: Number.NaN,
        damage: 0.1,
        lexiconControl: 0.15,
        parseFailure: 0.2,
      },
      model: {
        available: true,
        parseRate: -0.00001,
        calls: -3,
        cacheHits: 0,
        failures: 0,
        attempted: 0,
      },
      damage: {
        poolGrowth: { n: 10, mean: -0.00001 },
      },
      decision: {
        label: 'PASS',
        gatesOk: true,
        oppGain: -0.00001,
        qualGain: 0,
        supportDrop: -0.00001,
      },
    })
  );

  // determinism.mismatches read once and both places show 0
  assert.equal(mismatchReads, 1);
  assert.equal((md.match(/Mismatches: 0\.|mismatches: 0\./g) ?? []).length, 2);

  // holdout.b0 read once in table()
  assert.equal(b0Reads, 1);

  // No -0.0 anywhere
  assert.ok(!md.includes('-0.0'));
  assert.ok(!md.includes('-0.00'));

  // ci95 with length 3 or lo > hi omitted
  assert.ok(
    md.includes('| b0 | 0.0% [0.0, 0.0] n=10 | 50.0% n=10 | 50.0% n=10 |')
  );

  // Invalid counts render as n/a (never 0)
  assert.ok(md.includes('Holdout n=n/a.'));
  assert.ok(md.includes('Development n=n/a.'));
  assert.ok(md.includes('Instances n=n/a. Corpus size n/a.'));
  assert.ok(md.includes('Model calls n/a,'));

  // Out-of-range gates render as n/a
  assert.ok(md.includes('- OppositionRecall@50 ≥ n/a'));
  assert.ok(md.includes('- QualifierRecall@50 ≥ n/a'));
  assert.ok(
    md.includes(
      '- Support recall drops no more than n/a points versus holdout B0'
    )
  );

  // Throwing getter in relationTotals skips only that element
  assert.ok(md.includes('G1 relation totals: ok1 5, ok2 7.'));
});

test('renderReport rejects non-plain objects/revoked Proxies and supports cross-realm arrays', () => {
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();

  assert.throws(() => renderReport(null), TypeError);
  assert.throws(() => renderReport([]), TypeError);
  assert.throws(() => renderReport(new Date()), TypeError);
  assert.throws(() => renderReport(new Map()), TypeError);
  assert.throws(() => renderReport(revoked.proxy), TypeError);

  const xrCi = vm.runInNewContext('[0.2, 0.8]');
  const xrRel = vm.runInNewContext('[{ relation: "permits", count: 4 }]');
  const md = renderReport(
    makeValidSummary({
      holdout: {
        b0: {
          support: { n: 10, mean: 0.5, ci95: xrCi },
          opposition: { n: 10, mean: 0.5 },
          qualifier: { n: 10, mean: 0.5 },
        },
      },
      relationTotals: xrRel,
    })
  );
  assert.ok(md.includes('50.0% [20.0, 80.0] n=10'));
  assert.ok(md.includes('G1 relation totals: permits 4.'));
});
