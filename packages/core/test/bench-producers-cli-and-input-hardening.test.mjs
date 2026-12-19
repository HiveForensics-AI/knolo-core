import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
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

test('parseBenchProducersArgs validates CLI flags and runProducersBenchmark runs all 4 domains over 15 scenarios', () => {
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
      scenarios: 15,
      domains: ['contracts', 'policy', 'operations', 'generic'],
      output: outFile,
      silent: true,
    });
    assert.equal(report.scenariosPerDomain, 15);
    assert.equal(report.producers.length, 6);
    for (const domainId of ['contracts', 'policy', 'operations', 'generic']) {
      const row = report.producers.find((p) => p.domain === domainId);
      assert.ok(row, `missing producer row for ${domainId}`);
      assert.equal(row.scenarios, 15);
      assert.equal(row.relation.microPrecision, 1);
      assert.equal(row.relation.microRecall, 1);
      assert.equal(row.kar.statusAgreement, 1);
    }
    assert.equal(fs.existsSync(outFile), true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('v2 hardening: referenceOf tuple/binding validation & no-aliasing, finish bounds, round overflow, readStrictArray, options, and scenario spec', () => {
  // referenceOf: validate relations tuples and binding objects, clone requirements without aliasing
  const bySource = new Map([['support.md', 'obj-1']]);
  assert.throws(
    () =>
      referenceOf(
        { concepts: ['a'], relations: [['a', 'b']], bindings: [] },
        bySource
      ),
    RangeError
  );
  assert.throws(
    () =>
      referenceOf(
        { concepts: ['a'], relations: [['a', 123, 'b']], bindings: [] },
        bySource
      ),
    TypeError
  );
  assert.throws(
    () =>
      referenceOf(
        { concepts: ['a'], relations: [], bindings: [null] },
        bySource
      ),
    TypeError
  );
  assert.throws(
    () =>
      referenceOf({ concepts: ['a'], relations: [], bindings: [[]] }, bySource),
    TypeError
  );
  assert.throws(
    () =>
      referenceOf(
        {
          concepts: ['a'],
          relations: [],
          bindings: [
            { concept: 1, source: 'support.md', requirements: ['r1'] },
          ],
        },
        bySource
      ),
    TypeError
  );
  const origReqs = ['req-a'];
  const ref = referenceOf(
    {
      concepts: ['a'],
      relations: [['a', 'permits', 'b']],
      bindings: [
        { concept: 'a', source: 'support.md', requirements: origReqs },
      ],
    },
    bySource
  );
  origReqs.push('mutated');
  assert.deepEqual(ref.bindings[0].requirements, ['req-a']);
  assert.deepEqual(ref.requirements, ['req-a']);

  // finish() bounds on precision/recall and -0 rejection
  assert.throws(
    () =>
      finish(
        { precision: -0.1, recall: 1, proposed: 1, reference: 1, hit: 1 },
        2
      ),
    RangeError
  );
  assert.throws(
    () =>
      finish(
        { precision: 2.1, recall: 1, proposed: 1, reference: 1, hit: 1 },
        2
      ),
    RangeError
  );
  assert.throws(
    () =>
      finish(
        { precision: -0, recall: 1, proposed: 1, reference: 1, hit: 1 },
        2
      ),
    RangeError
  );
  assert.throws(
    () =>
      finish({ precision: 1, recall: 3, proposed: 1, reference: 1, hit: 1 }, 2),
    RangeError
  );
  assert.throws(
    () =>
      finish(
        { precision: 1, recall: -0, proposed: 1, reference: 1, hit: 1 },
        2
      ),
    RangeError
  );

  // round() overflow safety for large finite numbers
  assert.equal(round(Number.MAX_VALUE), Number.MAX_VALUE);
  assert.equal(round(-Number.MAX_VALUE), -Number.MAX_VALUE);
  assert.equal(round(1e20), 1e20);

  // readStrictArray setter-only accessor must not leak Object.prototype.get
  const setterArr = [];
  Object.defineProperty(setterArr, 0, {
    set() {},
    enumerable: true,
    configurable: true,
  });
  Object.defineProperty(Object.prototype, 'get', {
    value: () => 'polluted',
    configurable: true,
    writable: true,
  });
  try {
    assert.throws(
      () => score({ proposed: setterArr, reference: [] }),
      TypeError
    );
  } finally {
    delete Object.prototype.get;
  }

  // assertObject rejects arrays
  assert.throws(() => score([]), TypeError);
  assert.throws(() => finish([], 1), TypeError);
  assert.throws(() => referenceOf([], new Map()), TypeError);
  assert.throws(() => scenario([], 0), TypeError);
  assert.throws(() => runProducersBenchmark([]), TypeError);

  // scenario() validates spec structure
  assert.throws(() => scenario({}, 0), TypeError);
  assert.throws(
    () =>
      scenario(
        {
          meta: {},
          support: { text: 'x', relation: ['a', 'b'], binding: ['a', 'b'] },
          incomplete: '',
          dateLine: '',
          plans: { support: 's' },
        },
        0
      ),
    RangeError
  );

  // Duplicate domains, output whitespace/single-dash, scenarios max bound, options hardening
  assert.throws(
    () => runProducersBenchmark({ domains: ['generic', 'generic'] }),
    RangeError
  );
  assert.throws(
    () => parseBenchProducersArgs(['--output', '  --domains']),
    RangeError
  );
  assert.throws(() => parseBenchProducersArgs(['--output', '-h']), RangeError);
  assert.throws(
    () => parseBenchProducersArgs(['--scenarios', '100001']),
    RangeError
  );
  assert.throws(
    () => runProducersBenchmark({ scenarios: 100_001 }),
    RangeError
  );
  const revokedOpts = Proxy.revocable({}, {});
  revokedOpts.revoke();
  assert.throws(() => runProducersBenchmark(revokedOpts.proxy), TypeError);
  assert.throws(
    () => runProducersBenchmark({ domains: ['generic'], silent: 1 }),
    TypeError
  );
});

test('CLI subprocess smoke test executes bench-producers.mjs via isMainModule()', () => {
  const scriptPath = fileURLToPath(
    new URL('../scripts/bench-producers.mjs', import.meta.url)
  );
  const tmpDir = fs.mkdtempSync(
    path.join(os.tmpdir(), 'knolo-bench-producers-cli-')
  );
  try {
    const outFile = path.join(tmpDir, 'cli-producers.json');
    const res = spawnSync(
      process.execPath,
      [
        scriptPath,
        '--scenarios',
        '1',
        '--domains',
        'generic',
        '--output',
        outFile,
      ],
      { encoding: 'utf8' }
    );
    assert.equal(res.status, 0, res.stderr || res.stdout);
    assert.equal(fs.existsSync(outFile), true);
    const written = JSON.parse(fs.readFileSync(outFile, 'utf8'));
    assert.equal(written.scenariosPerDomain, 1);
    assert.equal(written.producers.length, 3);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('v3 hardening: readStrictArray Proxy get traps, length bounds/TOCTOU, and readProp prototype/null-proto safety', () => {
  // Legitimate Proxy get trap must be honored
  const mapped = new Proxy(['x', 'y'], {
    get(target, prop, receiver) {
      if (prop === '0') return 'a';
      if (prop === '1') return 'b';
      return Reflect.get(target, prop, receiver);
    },
  });
  const res = score({ proposed: mapped, reference: ['a', 'b'] });
  assert.equal(res.hit, 2);
  assert.equal(res.proposed, 2);
  assert.equal(res.reference, 2);

  // Throwing Proxy get trap and getOwnPropertyDescriptor trap
  const throwingGet = new Proxy(['a'], {
    get(target, prop, receiver) {
      if (prop === '0') throw new Error('get trap boom');
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => score({ proposed: throwingGet, reference: [] }),
    TypeError
  );

  const throwingHasOwn = new Proxy(['a'], {
    getOwnPropertyDescriptor(target, prop) {
      if (prop === '0') throw new Error('descriptor trap boom');
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
  });
  assert.throws(
    () => score({ proposed: throwingHasOwn, reference: [] }),
    TypeError
  );

  // Length exceeding uint32 max (0xffffffff)
  const hugeLen = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return 0x100000000;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(() => score({ proposed: hugeLen, reference: [] }), RangeError);

  // TOCTOU length mutation during element read
  const mutating = ['a', 'b'];
  Object.defineProperty(mutating, 0, {
    enumerable: true,
    configurable: true,
    get() {
      mutating.push('c');
      return 'a';
    },
  });
  assert.throws(() => score({ proposed: mutating, reference: [] }), RangeError);

  // readProp: throwing getter, throwing Proxy get trap, Object.prototype pollution, and Object.create(null)
  const throwingOpt = {};
  Object.defineProperty(throwingOpt, 'scenarios', {
    enumerable: true,
    configurable: true,
    get() {
      throw new Error('opt getter boom');
    },
  });
  assert.throws(() => runProducersBenchmark(throwingOpt), TypeError);

  const throwingOptProxy = new Proxy(
    { scenarios: 1 },
    {
      get() {
        throw new Error('opt proxy boom');
      },
    }
  );
  assert.throws(() => runProducersBenchmark(throwingOptProxy), TypeError);

  const tmpDir = fs.mkdtempSync(
    path.join(os.tmpdir(), 'knolo-bench-producers-v3-')
  );
  try {
    const outFile = path.join(tmpDir, 'out.json');
    Object.defineProperty(Object.prototype, 'silent', {
      value: 'not-a-boolean',
      configurable: true,
      writable: true,
    });
    Object.defineProperty(Object.prototype, 'scenarios', {
      value: -1,
      configurable: true,
      writable: true,
    });
    try {
      const report = runProducersBenchmark({
        scenarios: 1,
        domains: ['generic'],
        output: outFile,
      });
      assert.equal(report.scenariosPerDomain, 1);

      const nullProtoOpts = Object.assign(Object.create(null), {
        scenarios: 1,
        domains: ['generic'],
        output: outFile,
        silent: true,
      });
      const nullReport = runProducersBenchmark(nullProtoOpts);
      assert.equal(nullReport.scenariosPerDomain, 1);
    } finally {
      delete Object.prototype.silent;
      delete Object.prototype.scenarios;
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
