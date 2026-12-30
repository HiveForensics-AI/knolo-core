import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { explainKarResult } from '../explain.mjs';

test('explainKarResult rejects null, exotic, inherited envelopes/contexts and guards sparse 10M arrays, -0, symbols, and revoked Proxies', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    assert.throws(() => explainKarResult(null, {}), TypeError);
    assert.throws(
      () => explainKarResult({ status: 'SATISFIED' }, null),
      TypeError
    );

    const strippedErr = Object.assign(
      Object.setPrototypeOf(new Error('x'), null),
      { status: 'SATISFIED' }
    );
    assert.throws(() => explainKarResult(strippedErr, {}), TypeError);

    const inheritedKar = Object.create({ status: 'SATISFIED' });
    assert.throws(() => explainKarResult(inheritedKar, {}), TypeError);

    const inheritedCoverage = Object.create({
      F_S: { required: 1, covered: 0 },
    });
    const explained = explainKarResult(
      {
        status: 'UNSATISFIED_EVIDENCE_REQUIREMENTS',
        evidenceIds: ['e1', 42],
        choices: [null, { evidenceId: 'e1', frontiers: ['F_S'] }],
        witnesses: [
          null,
          {
            frontier: 'F_S',
            evidenceId: 'e1',
            path: [null, { relation: 'r1' }],
          },
        ],
        decision: { coverage: inheritedCoverage },
        frontiers: Object.create({ F_S: ['leaked'] }),
        roots: Object.create({ karRoot: 'sha256-leaked' }),
      },
      { plan: null, graph: { nodes: 'not-array' }, query: 'q' }
    );
    assert.equal(explained.status, 'UNSATISFIED_EVIDENCE_REQUIREMENTS');
    assert.deepEqual(explained.abstention.unmet, []);
    assert.equal(explained.evidence.length, 1);
    assert.deepEqual(explained.evidence[0].relations, ['r1']);
    assert.equal(
      explained.lines.some((line) => line.includes('leaked')),
      false
    );

    const rejected = Promise.reject(new Error('probe'));
    rejected.catch(() => {});
    const xrRejected = vm.runInNewContext(
      'const p = Promise.reject(new Error("xr")); p.catch(() => {}); Object.setPrototypeOf(p, null); p'
    );
    const strippedExotics = [
      Object.assign(Object.setPrototypeOf(new WeakRef({}), null), {
        status: 'SATISFIED',
      }),
      Object.assign(
        Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
        { status: 'SATISFIED' }
      ),
      Object.assign(Object.setPrototypeOf(Promise.resolve(), null), {
        status: 'SATISFIED',
      }),
      Object.assign(Object.setPrototypeOf(rejected, null), {
        status: 'SATISFIED',
      }),
      Object.assign(
        vm.runInNewContext('Object.setPrototypeOf(new WeakRef({}), null)'),
        { status: 'SATISFIED' }
      ),
      Object.assign(
        vm.runInNewContext(
          'Object.setPrototypeOf(new FinalizationRegistry(() => {}), null)'
        ),
        { status: 'SATISFIED' }
      ),
      Object.assign(xrRejected, { status: 'SATISFIED' }),
      Object.assign(Object.setPrototypeOf(new Date(), null), {
        status: 'SATISFIED',
      }),
      Object.assign(Object.setPrototypeOf(new Map(), null), {
        status: 'SATISFIED',
      }),
      Object.assign(Object.setPrototypeOf(new DOMException('d'), null), {
        status: 'SATISFIED',
      }),
      Object.assign(
        Object.setPrototypeOf(new URL('https://example.test'), null),
        { status: 'SATISFIED' }
      ),
      Object.assign(
        Object.setPrototypeOf(
          new URL('https://example.test'),
          Object.prototype
        ),
        { status: 'SATISFIED' }
      ),
      Object.assign(Object.setPrototypeOf(new URLSearchParams('a=1'), null), {
        status: 'SATISFIED',
      }),
      Object.assign(
        Object.setPrototypeOf(new URLSearchParams('a=1'), Object.prototype),
        { status: 'SATISFIED' }
      ),
    ];
    for (const exotic of strippedExotics) {
      assert.throws(
        () => explainKarResult(exotic, {}),
        /explainKarResult requires a plain envelope or KarResult object/
      );
      assert.throws(
        () => explainKarResult({ status: 'SATISFIED' }, exotic),
        /explainKarResult requires a plain context object/
      );
    }

    const revoked = Proxy.revocable({}, {});
    revoked.revoke();
    assert.throws(
      () => explainKarResult(revoked.proxy, {}),
      /explainKarResult requires a plain envelope or KarResult object/
    );
    assert.throws(
      () => explainKarResult({ status: 'SATISFIED' }, revoked.proxy),
      /explainKarResult requires a plain context object/
    );
    const withRevokedArrays = explainKarResult(
      {
        status: 'SATISFIED',
        evidenceIds: revoked.proxy,
        choices: revoked.proxy,
        witnesses: revoked.proxy,
        frontiers: { F_S: revoked.proxy },
      },
      { plan: null, graph: { nodes: revoked.proxy }, query: 'q' }
    );
    assert.equal(withRevokedArrays.status, 'SATISFIED');
    assert.deepEqual(withRevokedArrays.evidence, []);

    const sparse10m = new Array(10_000_000);
    const sparseTail = [];
    sparseTail[10_000_000] = 'e1';
    const negZeroLen = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') return -0;
        return Reflect.get(target, prop, receiver);
      },
    });
    const t0 = Date.now();
    const sparseExplained = explainKarResult(
      {
        status: 'UNSATISFIED_EVIDENCE_REQUIREMENTS',
        evidenceIds: sparse10m,
        choices: sparseTail,
        witnesses: sparse10m,
        frontiers: { F_S: sparse10m, F_O: negZeroLen },
        decision: { coverage: { F_S: { required: 1, covered: -0 } } },
      },
      {
        plan: { anchor: { mode: 'recompute', procedure: Symbol('proc') } },
        graph: { nodes: sparse10m },
        query: 'q',
      }
    );
    assert.ok(Date.now() - t0 < 500, 'sparse 10M rejection must be O(1)');
    assert.deepEqual(sparseExplained.evidence, []);
    assert.deepEqual(sparseExplained.abstention.unmet, []);
    assert.equal(sparseExplained.grounding.procedure, '');

    let statusReads = 0;
    const toctouKar = {};
    Object.defineProperty(toctouKar, 'status', {
      enumerable: true,
      get() {
        statusReads += 1;
        return statusReads === 1 ? 'SATISFIED' : 123;
      },
    });
    const resToctou = explainKarResult(toctouKar, {});
    assert.equal(statusReads, 1);
    assert.equal(resToctou.status, 'SATISFIED');

    const throwingStatus = {};
    Object.defineProperty(throwingStatus, 'status', {
      enumerable: true,
      get() {
        throw new Error('boom');
      },
    });
    assert.throws(() => explainKarResult(throwingStatus, {}), TypeError);

    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
