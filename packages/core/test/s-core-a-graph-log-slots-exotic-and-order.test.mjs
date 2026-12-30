import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import vm from 'node:vm';
import {
  appendOp,
  applyClaimGraphLog,
  createGraphLog,
  deserializeClaimGraphLog,
  mergeClaimGraphLogs,
  serializeClaimGraphLog,
} from '../dist/graph/log.js';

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

test('deserializeClaimGraphLog rejects shrunk OOB resizable ArrayBuffer views, detached buffers, and own __proto__', () => {
  const rab = new ArrayBuffer(32, { maxByteLength: 64 });
  const oob = new Uint8Array(rab, 16, 8);
  rab.resize(4);
  assert.throws(
    () => deserializeClaimGraphLog(oob),
    /Invalid ClaimGraphLog payload/
  );

  const protoJson = new TextEncoder().encode(
    '{"version":1,"__proto__":{"polluted":true},"ops":[]}'
  );
  assert.throws(
    () => deserializeClaimGraphLog(protoJson),
    /Invalid ClaimGraphLog payload/
  );

  const badOpJson = new TextEncoder().encode(
    '{"version":1,"ops":[{"op":"upsert_node","label":"a","ts":-0,"actor":"u"}]}'
  );
  assert.throws(
    () => deserializeClaimGraphLog(badOpJson),
    /Invalid ClaimGraphLog payload/
  );

  const valid = appendOp(createGraphLog(), {
    op: 'upsert_node',
    label: 'Alpha',
    ts: 1,
    actor: 'a',
  });
  const rt = deserializeClaimGraphLog(serializeClaimGraphLog(valid));
  assert.deepEqual(rt, valid);
});

test('graph/log rejects exotic built-ins, revoked Proxies, sparse 10M ops in O(1), and 0 -> -0 mutLen', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const validOp = { op: 'upsert_node', label: 'A', ts: 1, actor: 'u' };
    const validLog = createGraphLog();
    const emptyGraph = { version: 1, nodes: [], edges: [] };

    for (const badLog of makeExoticsWithFields({ version: 1, ops: [] })) {
      assert.throws(() => appendOp(badLog, validOp), TypeError);
      assert.throws(() => mergeClaimGraphLogs(badLog, validLog), TypeError);
      assert.throws(() => serializeClaimGraphLog(badLog), TypeError);
      assert.throws(() => applyClaimGraphLog(emptyGraph, badLog), TypeError);
    }

    const sparse = new Array(10_000_000);
    const t0 = performance.now();
    assert.throws(
      () => serializeClaimGraphLog({ version: 1, ops: sparse }),
      TypeError
    );
    assert.ok(performance.now() - t0 < 200);

    let reads = 0;
    const mutOps = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') {
          reads += 1;
          return reads === 1 ? 0 : -0;
        }
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.throws(
      () => serializeClaimGraphLog({ version: 1, ops: mutOps }),
      TypeError
    );

    await new Promise((r) => setTimeout(r, 15));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
