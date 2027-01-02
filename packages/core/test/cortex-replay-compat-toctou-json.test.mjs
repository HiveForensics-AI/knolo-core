import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { replayHashBeforeSortedPlans } from '../dist/cortex/replay_compat.js';
import { mountPack, queryWithReceipt } from '../dist/index.js';

const vectors = new URL('../../../conformance/cortex/v1/', import.meta.url);
const stored = JSON.parse(
  readFileSync(new URL('trace-core-6.2.6.json', vectors), 'utf8')
);
const image = new Uint8Array(Buffer.from(stored.image, 'base64'));

async function sampleReceipt() {
  const pack = await mountPack({ src: image });
  return queryWithReceipt(pack, 'pump inspection').receipt;
}

test('W11-BUG-12: replayHashBeforeSortedPlans reads receipt.plan once (no TOCTOU double-read) and preserves exact hash', async () => {
  const base = await sampleReceipt();
  const expected = replayHashBeforeSortedPlans(base);
  assert.match(expected, /^sha256-[0-9a-f]{64}$/);

  let planReads = 0;
  let hitsReads = 0;
  const wrapped = {};
  for (const key of Object.keys(base)) {
    if (key === 'plan') {
      Object.defineProperty(wrapped, 'plan', {
        enumerable: true,
        get() {
          planReads += 1;
          return planReads === 1 ? base.plan : { tampered: true };
        },
      });
    } else if (key === 'hits') {
      Object.defineProperty(wrapped, 'hits', {
        enumerable: true,
        get() {
          hitsReads += 1;
          return hitsReads === 1 ? base.hits : [{ id: 'forged' }];
        },
      });
    } else {
      wrapped[key] = base[key];
    }
  }

  const actual = replayHashBeforeSortedPlans(wrapped);
  assert.equal(planReads, 1);
  assert.equal(hitsReads, 1);
  assert.equal(actual, expected);
});

test('W11-BUG-12: replayHashBeforeSortedPlans returns undefined instead of throwing on circular, BigInt, throwing toJSON, proxies, sparse arrays, -0, and exotics', async () => {
  const base = await sampleReceipt();
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    // Circular structure in hits
    const circularHits = [];
    circularHits.push(circularHits);
    assert.equal(
      replayHashBeforeSortedPlans({ ...base, hits: circularHits }),
      undefined
    );

    // BigInt value in receipt
    assert.equal(
      replayHashBeforeSortedPlans({ ...base, extraBig: 1n }),
      undefined
    );

    // Throwing toJSON on nested value
    assert.equal(
      replayHashBeforeSortedPlans({
        ...base,
        hits: [
          {
            toJSON() {
              throw new Error('toJSON-boom');
            },
          },
        ],
      }),
      undefined
    );

    // Non-throwing custom toJSON spoofing
    assert.equal(
      replayHashBeforeSortedPlans({
        ...base,
        hits: [
          {
            id: 'real',
            toJSON() {
              return { id: 'spoofed' };
            },
          },
        ],
      }),
      undefined
    );

    // Revoked Proxy as receipt, plan, and nested field
    const revTop = Proxy.revocable({}, {});
    revTop.revoke();
    assert.equal(replayHashBeforeSortedPlans(revTop.proxy), undefined);

    const revPlan = Proxy.revocable({}, {});
    revPlan.revoke();
    assert.equal(
      replayHashBeforeSortedPlans({ ...base, plan: revPlan.proxy }),
      undefined
    );

    const revAnalyzer = Proxy.revocable({}, {});
    revAnalyzer.revoke();
    assert.equal(
      replayHashBeforeSortedPlans({
        ...base,
        plan: { ...base.plan, analyzer: revAnalyzer.proxy },
      }),
      undefined
    );

    // Throwing getter on receipt
    const throwingReceipt = { ...base };
    Object.defineProperty(throwingReceipt, 'hits', {
      enumerable: true,
      get() {
        throw new Error('getter-boom');
      },
    });
    assert.equal(replayHashBeforeSortedPlans(throwingReceipt), undefined);

    // O(1) sparse array DoS rejection
    const sparseBig = [];
    sparseBig.length = 10_000_000;
    const start = performance.now();
    assert.equal(
      replayHashBeforeSortedPlans({ ...base, hits: sparseBig }),
      undefined
    );
    assert.ok(performance.now() - start < 500);

    // 0 -> -0 mutating length array Proxy
    let lenReads = 0;
    const mutZero = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') {
          lenReads += 1;
          return lenReads === 1 ? 0 : -0;
        }
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.equal(
      replayHashBeforeSortedPlans({ ...base, hits: mutZero }),
      undefined
    );

    // -0, NaN, Infinity
    assert.equal(
      replayHashBeforeSortedPlans({
        ...base,
        plan: { ...base.plan, version: -0 },
      }),
      undefined
    );
    assert.equal(
      replayHashBeforeSortedPlans({
        ...base,
        plan: { ...base.plan, version: Number.NaN },
      }),
      undefined
    );

    // Own __proto__ key leaves Object.prototype unpolluted
    const protoPlan = JSON.parse(
      `{"__proto__":{"polluted":true},${JSON.stringify(base.plan).slice(1)}`
    );
    assert.equal(
      replayHashBeforeSortedPlans({ ...base, plan: protoPlan }),
      undefined
    );
    assert.equal({}.polluted, undefined);

    // Non-object / null / array receipt or plan.analyzer
    assert.equal(replayHashBeforeSortedPlans(null), undefined);
    assert.equal(replayHashBeforeSortedPlans(undefined), undefined);
    assert.equal(replayHashBeforeSortedPlans([]), undefined);
    assert.equal(
      replayHashBeforeSortedPlans({
        ...base,
        plan: { ...base.plan, analyzer: null },
      }),
      undefined
    );

    // Exotic built-ins (including stripped prototypes & handled rejected Promise)
    const rej = Promise.reject(new Error('probe'));
    rej.catch(() => {});
    const strippedRej = Object.setPrototypeOf(
      (() => {
        const p = Promise.reject(new Error('stripped'));
        p.catch(() => {});
        return p;
      })(),
      null
    );
    const mapIter = new Map().entries();
    const setIter = new Set().values();
    const exotics = [
      new Date(),
      new Map(),
      new Set(),
      new URL('https://example.com'),
      new URLSearchParams('a=1'),
      new WeakRef({}),
      new FinalizationRegistry(() => {}),
      new DOMException('bad'),
      rej,
      strippedRej,
      mapIter,
      setIter,
      Object.setPrototypeOf(new URL('https://example.com'), null),
      Object.setPrototypeOf(new URLSearchParams('a=1'), null),
      Object.setPrototypeOf(new WeakRef({}), null),
      Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
      Object.setPrototypeOf(new Map().entries(), null),
      Object.setPrototypeOf(new Set().values(), null),
      Object.setPrototypeOf(new Blob([]), null),
      Object.setPrototypeOf(new AbortController().signal, null),
      Object.setPrototypeOf(new TextEncoder(), null),
      Object.setPrototypeOf(new TextDecoder(), null),
      vm.runInNewContext('new WeakRef({})'),
      Object.create({ inherited: true }),
      { [Symbol.toStringTag]: 'Map' },
    ];
    for (const exotic of exotics) {
      assert.equal(
        replayHashBeforeSortedPlans({ ...base, hits: [exotic] }),
        undefined
      );
    }
    assert.equal(unhandled.length, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
