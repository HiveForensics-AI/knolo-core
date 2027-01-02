import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  assertToolAllowed,
  buildSystemPrompt,
  isToolAllowed,
  validateAgentDefinition,
  validateAgentRegistry,
} from '../dist/index.js';

function makeGoodAgent() {
  return {
    id: 'support-bot',
    version: 1,
    systemPrompt: ['Be concise.'],
    retrievalDefaults: {
      namespace: ['docs'],
    },
    toolPolicy: {
      mode: 'allow',
      tools: ['search'],
    },
  };
}

function makeStrippedExotics() {
  const mk = (factory, proto) => {
    const obj = factory();
    Object.setPrototypeOf(obj, proto);
    return obj;
  };
  const factories = [
    () => new Error('e'),
    () => vm.runInNewContext('new Error("x")'),
    () => new Date(),
    () => /a/,
    () => new Map(),
    () => new Set(),
    () => new WeakMap(),
    () => new WeakSet(),
    () => new ArrayBuffer(4),
    () => new DataView(new ArrayBuffer(4)),
    () => new Uint8Array(4),
    () => new String('a'),
    () => new Number(1),
    () => new Boolean(true),
    () => Object(Symbol('s')),
    () => Object(1n),
    () => {
      const p = Promise.reject(new Error('probe'));
      p.catch(() => {});
      return p;
    },
    () => new WeakRef({}),
    () => vm.runInNewContext('new WeakRef({})'),
    () => new FinalizationRegistry(() => {}),
    () => new URL('https://example.com'),
    () => new URLSearchParams('a=1'),
    () => new DOMException('bad'),
    () => new AbortController(),
    () => new AbortController().signal,
    () => new EventTarget(),
    () => new Event('x'),
    () => new ReadableStream(),
    () => new WritableStream(),
    () => new TransformStream(),
    () => new Headers(),
    () => new FormData(),
    () => new Response(''),
    () => new Request('https://example.com'),
    () => new Blob([]),
    () => new TextEncoder(),
    () => new TextDecoder(),
    () => [][Symbol.iterator](),
    () => ''[Symbol.iterator](),
    () => ''.matchAll(/a/g),
    () => new Map().entries(),
    () => new Set().values(),
    () => (function* () {})(),
    () => new Intl.DateTimeFormat('en-US'),
    () => new Intl.NumberFormat('en-US'),
    () => new Intl.Collator('en-US'),
    () => new Intl.PluralRules('en-US'),
    () => new Intl.RelativeTimeFormat('en-US'),
    () => new Intl.ListFormat('en-US'),
    () => new Intl.Segmenter('en-US'),
    () => new Intl.DisplayNames(['en'], { type: 'region' }),
    () => new Intl.Locale('en-US'),
  ];
  const out = [];
  for (const f of factories) {
    out.push(mk(f, null));
    out.push(mk(f, Object.prototype));
  }
  return out;
}

test('W13-BUG-07: assertToolAllowed handles null-proto/revoked-Proxy toolId & throwing id getter, and isToolAllowed fails closed on throwing toolPolicy', () => {
  const good = makeGoodAgent();
  const rev = Proxy.revocable({}, {});
  rev.revoke();
  const throwingToString = {
    toString() {
      throw new Error('TOSTRING_BOOM');
    },
  };

  for (const badTool of [
    Object.create(null),
    rev.proxy,
    throwingToString,
    Symbol('bad-tool'),
  ]) {
    assert.throws(
      () => assertToolAllowed(good, badTool),
      (err) =>
        err instanceof Error &&
        !(err instanceof TypeError) &&
        /agent support-bot does not allow tool:/.test(err.message)
    );
  }

  // Throwing toolPolicy getter must make isToolAllowed return false (never leak raw exception)
  const throwPolicyAgent = {
    ...makeGoodAgent(),
    get toolPolicy() {
      throw new Error('BOOM_POLICY');
    },
  };
  assert.equal(isToolAllowed(throwPolicyAgent, 'search'), false);
  assert.throws(
    () => assertToolAllowed(throwPolicyAgent, 'search'),
    /agent support-bot does not allow tool: search/
  );

  // Throwing id getter on denied agent must fall back to <unknown>
  const throwIdAgent = {
    ...makeGoodAgent(),
    get id() {
      throw new Error('BOOM_ID');
    },
  };
  assert.throws(
    () => assertToolAllowed(throwIdAgent, 'forbidden'),
    /agent <unknown> does not allow tool: forbidden/
  );

  // Single-read toolPolicy getter in isToolAllowed
  let policyReads = 0;
  const singleReadAgent = { ...makeGoodAgent() };
  delete singleReadAgent.toolPolicy;
  Object.defineProperty(singleReadAgent, 'toolPolicy', {
    enumerable: true,
    get() {
      policyReads += 1;
      return policyReads === 1
        ? { mode: 'allow', tools: ['search'] }
        : { mode: 'deny', tools: ['search'] };
    },
  });
  assert.equal(isToolAllowed(singleReadAgent, 'search'), true);
  assert.equal(policyReads, 1);
});

test('W13-BUG-07: validateAgentDefinition/validateAgentRegistry/buildSystemPrompt guard revoked Proxies, O(1) sparse 10M arrays, and 0->-0 mutLen', () => {
  const revArr = Proxy.revocable([], {});
  revArr.revoke();

  assert.throws(
    () =>
      validateAgentDefinition({
        ...makeGoodAgent(),
        systemPrompt: revArr.proxy,
      }),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /systemPrompt/i.test(err.message)
  );
  assert.throws(
    () =>
      buildSystemPrompt({
        ...makeGoodAgent(),
        systemPrompt: revArr.proxy,
      }),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /systemPrompt/i.test(err.message)
  );
  assert.throws(
    () => validateAgentRegistry({ version: 1, agents: revArr.proxy }),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /agents must be an array/i.test(err.message)
  );

  // O(1) sparse 10M array rejection
  const sparse10M = [];
  sparse10M.length = 10_000_000;
  const t0 = performance.now();
  assert.throws(
    () =>
      validateAgentDefinition({
        ...makeGoodAgent(),
        systemPrompt: sparse10M,
      }),
    /systemPrompt/i
  );
  assert.ok(performance.now() - t0 < 500);

  // 0 -> -0 mutLen rejection
  let lenReads = 0;
  const mutLen = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenReads += 1;
        return lenReads === 1 ? 0 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => validateAgentRegistry({ version: 1, agents: mutLen }),
    /mutated/i
  );

  // Proxy throwing a revoked Proxy or Error with throwing .message getter must NOT escape catch block
  const revThrown = Proxy.revocable({}, {});
  revThrown.revoke();
  const boomMsgErr = new Error('orig');
  Object.defineProperty(boomMsgErr, 'message', {
    get() {
      throw new Error('MSG_BOOM');
    },
  });
  for (const thrown of [revThrown.proxy, boomMsgErr]) {
    const throwingAgents = new Proxy([makeGoodAgent()], {
      get(target, prop, receiver) {
        if (prop === '0') throw thrown;
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.throws(
      () => validateAgentRegistry({ version: 1, agents: throwingAgents }),
      (err) =>
        err instanceof Error &&
        !(err instanceof TypeError) &&
        /agent registry agents must be an array/i.test(err.message)
    );
  }
});

test('W13-BUG-07: agent metadata and isToolAllowed reject all Node 20/22 stripped exotics with 0 unhandledRejection', async () => {
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    for (const exotic of makeStrippedExotics()) {
      assert.throws(
        () =>
          validateAgentDefinition({
            ...makeGoodAgent(),
            metadata: exotic,
          }),
        /metadata must be a plain object/i
      );
      assert.equal(isToolAllowed(exotic, 'search'), false);
    }
    await new Promise((r) => setImmediate(r));
    assert.equal(unhandled.length, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
