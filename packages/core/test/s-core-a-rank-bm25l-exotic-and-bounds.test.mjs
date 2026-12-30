import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { rankBM25L } from '../dist/rank.js';

function makeExoticsWithFields(fields = {}) {
  const rejected = Promise.reject(new Error('probe'));
  rejected.catch(() => {});
  const xrRejected = vm.runInNewContext(
    'const p = Promise.reject(new Error("xr")); p.catch(() => {}); Object.setPrototypeOf(p, null); p'
  );
  const factories = [
    () => new Error('e'),
    () => new TypeError('t'),
    () => new DOMException('d'),
    () => new Date(),
    () => /abc/,
    () => new Map(),
    () => new Set(),
    () => new WeakMap(),
    () => new WeakSet(),
    () => new WeakRef({}),
    () => new FinalizationRegistry(() => {}),
    () => new ArrayBuffer(8),
    () => new Uint8Array(4),
    () => new DataView(new ArrayBuffer(8)),
    () => new Boolean(true),
    () => new Number(1),
    () => new String('s'),
    () => new URL('https://example.com'),
    () => new URLSearchParams('a=1'),
    () => new AbortController(),
    () => new AbortController().signal,
    () => new Blob(['x']),
    () => new Headers(),
    () => new FormData(),
    () => new Request('https://example.com'),
    () => new Response('ok'),
    () => new EventTarget(),
    () => new TextEncoder(),
    () => new TextDecoder(),
    () => new Event('x'),
    () => new ReadableStream(),
    () => new WritableStream(),
    () => new TransformStream(),
    () => [][Symbol.iterator](),
    () => ''[Symbol.iterator](),
    () => 'a'.matchAll(/a/g),
    () => (function* () {})(),
    () => new Intl.Collator('en-US'),
    () => new Intl.DateTimeFormat('en-US'),
    () => new Intl.DisplayNames(['en'], { type: 'region' }),
    () => new Intl.ListFormat('en-US'),
    () => new Intl.Locale('en-US'),
    () => new Intl.NumberFormat('en-US'),
    () => new Intl.PluralRules('en-US'),
    () => new Intl.RelativeTimeFormat('en-US'),
    () => new Intl.Segmenter('en-US'),
    () => {
      const mc = new MessageChannel();
      mc.port1.close();
      mc.port2.close();
      return mc.port1;
    },
  ];
  const out = [
    Object.assign(Object.setPrototypeOf(rejected, null), fields),
    Object.assign(xrRejected, fields),
  ];
  for (const make of factories) {
    out.push(Object.assign(Object.setPrototypeOf(make(), null), fields));
    out.push(
      Object.assign(Object.setPrototypeOf(make(), Object.prototype), fields)
    );
  }
  const revoked = Proxy.revocable({ ...fields }, {});
  revoked.revoke();
  out.push(revoked.proxy);
  return out;
}

function makeFixture() {
  const candidates = new Map([
    [0, { tf: new Map([[1, 2]]), headingScore: 0.5 }],
    [1, { tf: new Map([[1, 1]]) }],
  ]);
  const dfs = new Map([[1, 1]]);
  return { candidates, dfs };
}

test('rankBM25L rejects prototype-stripped exotics as opts, survives throwing getters, and single-reads proximityBonus', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const { candidates, dfs } = makeFixture();
    const baseline = rankBM25L(candidates, 10, 5, dfs, [10, 10]);
    const customK1 = rankBM25L(candidates, 10, 5, dfs, [10, 10], { k1: 10 });
    assert.notEqual(customK1[0].score, baseline[0].score);

    // Every stripped exotic carrying own { k1: 10 } must be ignored (fall back to baseline defaults)
    for (const badOpts of makeExoticsWithFields({ k1: 10 })) {
      const res = rankBM25L(candidates, 10, 5, dfs, [10, 10], badOpts);
      assert.equal(res[0].score, baseline[0].score);
    }

    // Throwing option getter must fall back cleanly without crashing
    const throwingOpts = {};
    Object.defineProperty(throwingOpts, 'k1', {
      enumerable: true,
      get() {
        throw new Error('boom');
      },
    });
    assert.equal(
      rankBM25L(candidates, 10, 5, dfs, [10, 10], throwingOpts)[0].score,
      baseline[0].score
    );

    // proximityBonus getter is evaluated strictly once across candidates
    let bonusReads = 0;
    const opts = {};
    Object.defineProperty(opts, 'proximityBonus', {
      enumerable: true,
      get() {
        bonusReads += 1;
        return () => 1.1;
      },
    });
    const ranked = rankBM25L(candidates, 10, 5, dfs, [10, 10], opts);
    assert.equal(bonusReads, 1);
    assert.equal(ranked.length, 2);

    await new Promise((r) => setTimeout(r, 15));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('rankBM25L ignores sparse local-prototype blockTokenLens holes and revoked Proxy lens arrays', () => {
  const { candidates, dfs } = makeFixture();
  const localProto = Object.create(Array.prototype);
  localProto[0] = 999999;
  const sparseLens = Object.setPrototypeOf([, 10], localProto);
  const resSparse = rankBM25L(candidates, 10, 5, dfs, sparseLens);
  const resNoLens = rankBM25L(candidates, 10, 5, dfs, [undefined, 10]);
  assert.equal(resSparse[0].score, resNoLens[0].score);

  const revokedLens = Proxy.revocable([10, 10], {});
  revokedLens.revoke();
  const resRevoked = rankBM25L(candidates, 10, 5, dfs, revokedLens.proxy);
  assert.equal(resRevoked.length, 2);
  assert.ok(Number.isFinite(resRevoked[0].score) && resRevoked[0].score > 0);
});
