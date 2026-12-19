import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { renderReport } from '../src/report.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const summaryPath = path.resolve(here, '../results/summary.json');

function makeMinimalSummary(overrides = {}) {
  return {
    commit: 'abc1234',
    seed: 20261009,
    generator: 'kar-theory-fixtures-1',
    instanceCount: 220,
    perScenario: 20,
    limited: false,
    distStale: false,
    parityMismatches: 0,
    primaryK: 5,
    primaryDepth: 50,
    determinismMismatches: 0,
    gates: {
      primaryK: 5,
      primaryDepth: 50,
      ceilingFeasibleN: 10,
      lexicalFeasibleN: 8,
      greedyComparable: 10,
      greedyMissRate: 0,
      greedyMsr: { mean: 1.0, median: 1.0, ci95: [1.0, 1.0], n: 10 },
      gate1CeilingConditionalDualDelta: { mean: 0.25, ci95: [0.1, 0.4], n: 10 },
    },
    decision: {
      label: 'GO',
      recommendation: 'proceed',
      reason: 'all gates met',
      cleanNegative: true,
    },
    strongerSignal: {
      n: 5,
      adversarialN: 10,
      b0Support: 0.5,
      oracleSupport: 1.0,
      b0Opposition: 0.0,
      oracleOpposition: 1.0,
      b0Qualifier: 0.5,
      oracleQualifier: 1.0,
      b0Size: 5.0,
      oracleSize: 2.0,
      b0Redundancy: 0.4,
      oracleRedundancy: 0.0,
    },
    ...overrides,
  };
}

test('renderReport validates top-level summary and rejects revoked Proxies', () => {
  for (const bad of [
    null,
    undefined,
    42,
    'summary',
    true,
    [],
    new Uint8Array(2),
  ]) {
    assert.throws(() => renderReport(bad), {
      name: 'TypeError',
      message: /summary must be/,
    });
  }
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  assert.throws(() => renderReport(revoked.proxy), {
    name: 'TypeError',
    message: /summary must be/,
  });
});

test('renderReport formats numeric edge cases safely without -0.0, Infinity, or crashes', () => {
  const summary = makeMinimalSummary({
    gates: {
      primaryK: 5,
      primaryDepth: 50,
      ceilingFeasibleN: 10,
      lexicalFeasibleN: 8,
      greedyComparable: 10,
      greedyMissRate: -0.00001,
      greedyMsr: {
        mean: -0.00001,
        median: -0.00001,
        ci95: [-0.00001, Infinity],
        n: 10,
      },
      gate1CeilingConditionalDualDelta: {
        mean: -0.00001,
        ci95: [0.1, null],
        n: 10,
      },
      gate1VsProductionMmr: { mean: Infinity, ci95: [0, 1], n: 10 },
      b2OppositionDelta: { mean: '0.5', ci95: [0.1, 0.2], n: 10 },
    },
    strongerSignal: {
      n: 5,
      adversarialN: 10,
      b0Support: -0.00001,
      oracleSupport: Infinity,
      b0Opposition: '0.5',
      oracleOpposition: true,
      b0Qualifier: undefined,
      oracleQualifier: null,
      b0Size: undefined,
      oracleSize: -0.0001,
      b0Redundancy: undefined,
      oracleRedundancy: Infinity,
    },
    latency: {
      buildMs: { p50: -0.0001, p95: undefined, max: Infinity, n: 5 },
      candidateMs: { p50: '1.5', p95: 2.0, max: 3.0, n: 5 },
    },
  });

  const md = renderReport(summary);
  assert.equal(md.includes('-0.0%'), false);
  assert.equal(md.includes('-0.00'), false);
  assert.equal(md.includes('-0.000'), false);
  assert.equal(md.includes('Infinity'), false);
  assert.equal(md.includes('NaN'), false);
  assert.equal(md.includes('50.0%'), false);
  assert.equal(md.includes('100.0%'), false);
  assert.equal(md.includes('0.0% (n=10)'), true);
  assert.equal(md.includes('p50 0.00 ms, p95 n/a ms, max n/a ms (n=5)'), true);
});

test('renderReport ignores prototype-inherited fields and survives revoked nested Proxies', () => {
  const revokedObj = Proxy.revocable({ mean: 0.5, n: 1 }, {});
  revokedObj.revoke();

  const proto = {
    gates: { primaryK: 999 },
    decision: { label: 'GO', recommendation: 'proceed' },
    byScenario: {
      INHERITED: {
        ceiling: { B0: { dual: { mean: 1, n: 1 } } },
        lexical: {},
        dual: {},
        recall: {},
      },
    },
    corpus: {
      INHERITED_CORPUS: {
        corpusSize: { mean: 99, n: 1 },
        scoredCount: { mean: 99, n: 1 },
      },
    },
  };
  const summary = Object.create(proto);
  summary.commit = 'deadbeef';
  summary.seed = 1;
  summary.generator = 'gen-1';
  summary.instanceCount = 0;
  summary.perScenario = 0;
  summary.primaryK = 5;
  summary.primaryDepth = 50;
  summary.determinismMismatches = 0;
  summary.gates = revokedObj.proxy;
  summary.decision = revokedObj.proxy;
  summary.planExample = revokedObj.proxy;
  summary.budgetCurve = { 5: revokedObj.proxy };
  summary.byScenario = { A: revokedObj.proxy };
  summary.determinism = [
    revokedObj.proxy,
    {
      id: 'ok-1',
      shuffleOracleMismatches: 2,
      shuffleBaselineMismatches: 'bad',
      replayMatch: false,
    },
  ];

  const md = renderReport(summary);
  assert.equal(md.includes('INHERITED'), false);
  assert.equal(md.includes('INHERITED_CORPUS'), false);
  assert.equal(md.includes('NaN'), false);
  assert.equal(md.includes('ok-1'), true);
});

test('renderReport enforces bounded sections and preserves Proxy get traps', () => {
  const hugeCurve = {};
  for (let i = 0; i < 10_005; i += 1) {
    hugeCurve[String(i)] = { feasibleN: 0 };
  }
  assert.throws(
    () => renderReport(makeMinimalSummary({ budgetCurve: hugeCurve })),
    RangeError
  );

  const hugeDet = new Array(10_005).fill({
    id: 'x',
    shuffleOracleMismatches: 0,
    shuffleBaselineMismatches: 0,
    replayMatch: true,
  });
  assert.throws(
    () => renderReport(makeMinimalSummary({ determinism: hugeDet })),
    RangeError
  );

  const proxiedSummary = new Proxy(makeMinimalSummary(), {
    get(target, prop, receiver) {
      if (prop === 'commit') return 'proxied-commit-sha';
      return Reflect.get(target, prop, receiver);
    },
  });
  const md = renderReport(proxiedSummary);
  assert.equal(md.includes('proxied-commit-sha'), true);
});

test('renderReport preserves real summary.json rendering without error', () => {
  const raw = JSON.parse(readFileSync(summaryPath, 'utf8'));
  const md = renderReport(raw);
  assert.equal(md.startsWith('# KAR theory validation'), true);
  assert.equal(md.includes('NaN'), false);
  assert.equal(md.includes('Infinity'), false);
  assert.equal(md.includes('-0.0%'), false);
});

test('rejects boxed primitives and bounds safeJson without invoking toJSON traps', () => {
  assert.throws(() => renderReport(new String('a'.repeat(50_000))), TypeError);
  let toJsonCalled = false;
  const hostileExpand = {
    a: 1,
    toJSON() {
      toJsonCalled = true;
      return 'hijacked';
    },
  };
  const hugeArr = Array.from({ length: 2000 }, (_, i) => i);
  const md = renderReport({
    planExample: {
      generate: hugeArr,
      rescore: ['ok'],
      expand: hostileExpand,
    },
    budgetCurve: new String('b'.repeat(50_000)),
  });
  assert.equal(toJsonCalled, false);
  assert.equal(md.includes('generate=[]'), true);
  assert.equal(md.includes('rescore=["ok"]'), true);
  assert.equal(md.includes('expand={"a":1}'), true);
});
