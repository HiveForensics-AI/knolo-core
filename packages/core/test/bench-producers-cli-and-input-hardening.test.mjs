import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  bindingKey,
  finish,
  parseBenchProducersArgs,
  ratio,
  referenceOf,
  relationKey,
  round,
  runProducersBenchmark,
  scenario,
  score,
} from '../scripts/bench-producers.mjs';

test('importing bench-producers.mjs does not execute benchmark at import time', () => {
  assert.equal(typeof parseBenchProducersArgs, 'function');
  assert.equal(typeof runProducersBenchmark, 'function');
});

test('relationKey and bindingKey prevent space/comma delimiter collisions and reject invalid/revoked inputs', () => {
  assert.notEqual(
    relationKey(['a b', 'c', 'd']),
    relationKey(['a', 'b c', 'd'])
  );
  assert.equal(
    relationKey(['agreement', 'permits', 'termination']),
    relationKey({ from: 'agreement', type: 'permits', to: 'termination' })
  );

  assert.notEqual(
    bindingKey({ concept: 'a b', source: 'c', requirements: ['r1'] }),
    bindingKey({ concept: 'a', source: 'b c', requirements: ['r1'] })
  );
  assert.notEqual(
    bindingKey({ concept: 'x', source: 's', requirements: ['a,b'] }),
    bindingKey({ concept: 'x', source: 's', requirements: ['a', 'b'] })
  );

  assert.throws(() => relationKey(null), TypeError);
  assert.throws(() => bindingKey(null), TypeError);
  assert.throws(
    () => bindingKey({ concept: 'x', source: 's', requirements: 'not-array' }),
    TypeError
  );

  const revoked = Proxy.revocable({ from: 'a', type: 'b', to: 'c' }, {});
  revoked.revoke();
  assert.throws(() => relationKey(revoked.proxy), TypeError);
});

test('referenceOf stores __proto__/constructor safely with null-prototype descriptors without polluting prototypes', () => {
  Object.defineProperty(Object.prototype, 'get', {
    value: () => 'polluted',
    configurable: true,
    writable: true,
  });
  try {
    const bySource = new Map([['support.md', '__proto__']]);
    const ref = referenceOf(
      {
        concepts: ['__proto__', 'constructor', 'agreement'],
        relations: [],
        bindings: [
          {
            concept: 'agreement',
            source: 'support.md',
            requirements: ['req-1'],
          },
        ],
      },
      bySource
    );
    assert.equal(Object.getPrototypeOf(ref.concepts), null);
    assert.equal(
      Object.prototype.hasOwnProperty.call(ref.concepts, '__proto__'),
      true
    );
    assert.equal(Object.getPrototypeOf(ref.evidence), null);
    assert.equal(
      Object.prototype.hasOwnProperty.call(ref.evidence, '__proto__'),
      true
    );
    assert.equal(Object.getPrototypeOf(ref.evidence['__proto__']), null);
    assert.equal(ref.evidence['__proto__'].objectId, '__proto__');
  } finally {
    delete Object.prototype.get;
  }

  assert.throws(() => referenceOf(null, new Map()), TypeError);
  assert.throws(
    () => referenceOf({ concepts: [], relations: [], bindings: [] }, {}),
    TypeError
  );
});

test('ratio, round, score, finish, and scenario reject invalid numbers, out-of-bounds hits, and revoked Proxies', () => {
  assert.throws(() => ratio(2, 1, 2), RangeError);
  assert.throws(() => ratio(2, 2, 1), RangeError);
  assert.throws(() => ratio(-1, 1, 1), RangeError);
  assert.throws(() => ratio(-0, 1, 1), RangeError);
  assert.throws(() => ratio(NaN, 1, 1), RangeError);
  assert.throws(() => round(NaN), RangeError);
  assert.throws(() => round(Infinity), RangeError);
  assert.equal(Object.is(round(-0), -0), false);

  assert.deepEqual(ratio(1, 2, 4), {
    precision: 0.5,
    recall: 0.25,
    proposed: 2,
    reference: 4,
    hit: 1,
  });
  assert.deepEqual(score({ proposed: ['a', 'b'], reference: ['b', 'c'] }), {
    precision: 0.5,
    recall: 0.5,
    proposed: 2,
    reference: 2,
    hit: 1,
  });

  assert.throws(() => score(null), TypeError);
  const revokedPairs = Proxy.revocable({ proposed: [], reference: [] }, {});
  revokedPairs.revoke();
  assert.throws(() => score(revokedPairs.proxy), TypeError);

  assert.throws(
    () =>
      finish({ precision: 1, recall: 1, proposed: 1, reference: 1, hit: 1 }, 0),
    RangeError
  );
  assert.throws(
    () =>
      finish(
        { precision: 1, recall: 1, proposed: 1, reference: 1, hit: 1 },
        -0
      ),
    RangeError
  );
  assert.equal(
    finish({ precision: 2, recall: 1, proposed: 4, reference: 2, hit: 2 }, 2)
      .precision,
    1
  );

  assert.throws(() => scenario(null, 0), TypeError);
  assert.throws(() => scenario({}, -1), RangeError);
  assert.throws(() => scenario({}, -0), RangeError);
});

test('parseBenchProducersArgs validates CLI flags and runProducersBenchmark runs on 1 scenario', () => {
  const defaults = parseBenchProducersArgs([]);
  assert.equal(defaults.scenarios, 100);
  assert.deepEqual(defaults.domains, [
    'contracts',
    'policy',
    'operations',
    'generic',
  ]);

  assert.throws(() => parseBenchProducersArgs('bad'), TypeError);
  assert.throws(() => parseBenchProducersArgs(['--unknown', '1']), RangeError);
  assert.throws(
    () => parseBenchProducersArgs(['--scenarios', '0']),
    RangeError
  );
  assert.throws(
    () => parseBenchProducersArgs(['--scenarios', '1', '--scenarios', '2']),
    RangeError
  );
  assert.throws(
    () => parseBenchProducersArgs(['--domains', 'nonexistent']),
    RangeError
  );
  assert.throws(() => parseBenchProducersArgs(['--output', '']), RangeError);
  assert.throws(
    () => parseBenchProducersArgs(['--output', 'bad\0file.json']),
    RangeError
  );
  assert.throws(
    () => parseBenchProducersArgs(['--output', '--domains']),
    RangeError
  );

  const tmpDir = fs.mkdtempSync(
    path.join(os.tmpdir(), 'knolo-bench-producers-')
  );
  try {
    const outFile = path.join(tmpDir, 'nested', 'producer-benchmarks.json');
    const report = runProducersBenchmark({
      scenarios: 1,
      domains: ['generic'],
      output: outFile,
      silent: true,
    });
    assert.equal(report.scenariosPerDomain, 1);
    assert.equal(report.producers.length, 3);
    assert.equal(fs.existsSync(outFile), true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
