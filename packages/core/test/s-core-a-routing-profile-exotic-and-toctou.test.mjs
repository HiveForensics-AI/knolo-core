import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import vm from 'node:vm';
import {
  getAgentRoutingProfileV1,
  getPackRoutingProfilesV1,
} from '../dist/routing_profile.js';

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

test('routing_profile rejects all prototype-stripped exotics and revoked Proxies while accepting cross-realm and inherited-proto plain records', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    for (const exotic of makeExoticsWithFields({ id: 'e' })) {
      assert.throws(() => getAgentRoutingProfileV1(exotic), TypeError);
      assert.throws(() => getPackRoutingProfilesV1(exotic), TypeError);
    }

    // Exotic toolPolicy fails closed to mode: 'unknown' AND clears toolPolicy to undefined
    for (const exoticPolicy of makeExoticsWithFields({
      mode: 'allow',
      tools: ['search'],
    })) {
      const prof = getAgentRoutingProfileV1({
        id: 'exotic-policy.agent',
        toolPolicy: exoticPolicy,
      });
      assert.deepEqual(prof.toolPolicySummary, { mode: 'unknown' });
      assert.equal(prof.toolPolicy, undefined);
    }

    // Cross-realm plain agent stays accepted
    const crossAgent = vm.runInNewContext(
      '({ id: "cross.agent", metadata: { tags: "alpha, beta" }, toolPolicy: { mode: "deny", tools: ["rm"] } })'
    );
    const crossProf = getAgentRoutingProfileV1(crossAgent);
    assert.equal(crossProf.agentId, 'cross.agent');
    assert.deepEqual(crossProf.tags, ['alpha', 'beta']);
    assert.deepEqual(crossProf.toolPolicySummary, {
      mode: 'mixed',
      denied: ['rm'],
    });

    await new Promise((r) => setTimeout(r, 15));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('routing_profile rejects 0 -> -0 mutating length and sparse 10M arrays in O(1)', () => {
  const makeMutLen = () => {
    let reads = 0;
    return new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') {
          reads += 1;
          return reads === 1 ? 0 : -0;
        }
        return Reflect.get(target, prop, receiver);
      },
    });
  };
  assert.throws(
    () =>
      getPackRoutingProfilesV1({ meta: { agents: { agents: makeMutLen() } } }),
    TypeError
  );
  const sparse = new Array(10_000_000);
  const t0 = performance.now();
  assert.throws(
    () => getPackRoutingProfilesV1({ meta: { agents: { agents: sparse } } }),
    TypeError
  );
  assert.ok(performance.now() - t0 < 200);

  const mutPolicyProf = getAgentRoutingProfileV1({
    id: 'mut-tools.agent',
    toolPolicy: { mode: 'allow', tools: makeMutLen() },
  });
  assert.deepEqual(mutPolicyProf.toolPolicySummary, { mode: 'unknown' });
  assert.equal(mutPolicyProf.toolPolicy, undefined);

  const sparsePolicyProf = getAgentRoutingProfileV1({
    id: 'sparse-tools.agent',
    toolPolicy: { mode: 'allow', tools: sparse },
  });
  assert.deepEqual(sparsePolicyProf.toolPolicySummary, { mode: 'unknown' });
  assert.equal(sparsePolicyProf.toolPolicy, undefined);
});
