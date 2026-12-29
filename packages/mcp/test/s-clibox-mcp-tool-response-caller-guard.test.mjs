import assert from 'node:assert/strict';
import test from 'node:test';
import { callerFrom, failure, success } from '../dist/tool-response.js';

test('callerFrom rejects boundary control chars before trimming and guards agentId', () => {
  const emptyServer = {
    server: { getClientVersion: () => ({ name: 'client-1' }) },
  };

  // Trailing/leading CR, LF, NUL in explicit sessionId must be rejected, falling through to clientInfo
  assert.deepEqual(callerFrom(emptyServer, 'agent-a', '\nspoofed\r'), {
    agentId: 'agent-a',
    sessionId: 'client-1',
  });
  assert.deepEqual(callerFrom(emptyServer, 'agent-a', '\0spoofed'), {
    agentId: 'agent-a',
    sessionId: 'client-1',
  });
  // Regular spaces are still trimmed cleanly
  assert.deepEqual(callerFrom(emptyServer, 'agent-a', '  sess-ok  '), {
    agentId: 'agent-a',
    sessionId: 'sess-ok',
  });

  // Invalid agentId must throw TypeError
  assert.throws(() => callerFrom(emptyServer, ''), TypeError);
  assert.throws(() => callerFrom(emptyServer, 'agent\n1'), TypeError);
  assert.throws(() => callerFrom(emptyServer, 'bad\ud800surrogate'), TypeError);
});

test('callerFrom, failure, and success guard revoked Proxies and prototype-stripped exotics', async () => {
  const throwingServer = {
    get server() {
      throw new Error('boom');
    },
  };
  assert.deepEqual(callerFrom(throwingServer, 'agent-a'), {
    agentId: 'agent-a',
  });

  const { proxy: revokedServer, revoke } = Proxy.revocable({}, {});
  revoke();
  assert.deepEqual(callerFrom(revokedServer, 'agent-a'), {
    agentId: 'agent-a',
  });

  // Revoked Proxy in success and failure fails closed cleanly
  assert.throws(() => success(revokedServer), TypeError);
  assert.equal(
    failure(revokedServer).content[0].text,
    'IMAGE_UNAVAILABLE: Knolo request failed.'
  );

  // Prototype-stripped Error with own name and spoofed Symbol.toStringTag must not spoof sessionId
  const strippedErr = Object.setPrototypeOf(new Error('boom'), null);
  Object.defineProperty(strippedErr, 'name', {
    value: 'spoofed-session',
    enumerable: true,
  });
  Object.defineProperty(strippedErr, Symbol.toStringTag, { value: 'Object' });
  const errServer = { server: { getClientVersion: () => strippedErr } };
  assert.deepEqual(callerFrom(errServer, 'agent-a'), { agentId: 'agent-a' });

  // Throwing getter on clientInfo.name must degrade safely
  const getterClient = {
    get name() {
      throw new Error('getter boom');
    },
  };
  const getterServer = { server: { getClientVersion: () => getterClient } };
  assert.deepEqual(callerFrom(getterServer, 'agent-a'), { agentId: 'agent-a' });

  // Revoked Proxy and prototype-stripped built-in exotics must not spoof sessionId (0 unhandledRejection)
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    const { proxy: revokedClient, revoke: revokeClient } = Proxy.revocable(
      { name: 'spoofed-session' },
      {}
    );
    revokeClient();

    const strippedWeakRef = Object.assign(
      Object.setPrototypeOf(new WeakRef({}), null),
      { name: 'spoofed-session' }
    );
    const strippedRegistry = Object.assign(
      Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
      { name: 'spoofed-session' }
    );
    const strippedPromise = Object.assign(
      Object.setPrototypeOf(Promise.resolve(1), null),
      { name: 'spoofed-session' }
    );
    const strippedRejected = Object.assign(
      Object.setPrototypeOf(Promise.reject(new Error('silent')), null),
      { name: 'spoofed-session' }
    );
    Promise.prototype.then.call(
      strippedRejected,
      () => {},
      () => {}
    );
    const strippedMap = Object.assign(Object.setPrototypeOf(new Map(), null), {
      name: 'spoofed-session',
    });
    const strippedSet = Object.assign(Object.setPrototypeOf(new Set(), null), {
      name: 'spoofed-session',
    });
    const strippedWeakMap = Object.assign(
      Object.setPrototypeOf(new WeakMap(), null),
      { name: 'spoofed-session' }
    );
    const strippedWeakSet = Object.assign(
      Object.setPrototypeOf(new WeakSet(), null),
      { name: 'spoofed-session' }
    );
    const strippedTypedArray = Object.assign(
      Object.setPrototypeOf(new Uint8Array(4), null),
      { name: 'spoofed-session' }
    );
    const strippedArrayBuffer = Object.assign(
      Object.setPrototypeOf(new ArrayBuffer(4), null),
      { name: 'spoofed-session' }
    );
    const strippedDataView = Object.assign(
      Object.setPrototypeOf(new DataView(new ArrayBuffer(4)), null),
      { name: 'spoofed-session' }
    );
    const strippedDate = Object.assign(
      Object.setPrototypeOf(new Date(), null),
      { name: 'spoofed-session' }
    );
    const strippedRegExp = Object.assign(Object.setPrototypeOf(/a/, null), {
      name: 'spoofed-session',
    });
    const strippedBoxedNum = Object.assign(
      Object.setPrototypeOf(new Number(1), null),
      { name: 'spoofed-session' }
    );
    const argsObj = Object.assign(
      (function () {
        return arguments;
      })(1),
      { name: 'spoofed-session' }
    );

    for (const exoticClient of [
      revokedClient,
      strippedWeakRef,
      strippedRegistry,
      strippedPromise,
      strippedRejected,
      strippedMap,
      strippedSet,
      strippedWeakMap,
      strippedWeakSet,
      strippedTypedArray,
      strippedArrayBuffer,
      strippedDataView,
      strippedDate,
      strippedRegExp,
      strippedBoxedNum,
      argsObj,
    ]) {
      const server = { server: { getClientVersion: () => exoticClient } };
      assert.deepEqual(callerFrom(server, 'agent-a'), { agentId: 'agent-a' });
    }
    await new Promise((r) => setImmediate(r));
    assert.equal(unhandled.length, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('callerFrom rejects stripped iterators/web exotics and success rejects exotic/non-object JSON results', () => {
  const moreExotics = [
    new Map().entries(),
    new Set().values(),
    [1].values(),
    'a'[Symbol.iterator](),
    'a'.matchAll(/a/g),
    new URL('https://example.test'),
    new URLSearchParams('a=1'),
    new DOMException('boom'),
    new AbortController().signal,
    new Blob(['a']),
    new TextEncoder(),
    new TextDecoder(),
  ].map((obj) =>
    Object.assign(Object.setPrototypeOf(obj, null), { name: 'evil-session' })
  );
  for (const exoticClient of moreExotics) {
    const server = { server: { getClientVersion: () => exoticClient } };
    assert.deepEqual(callerFrom(server, 'agent-a'), { agentId: 'agent-a' });
  }

  for (const badSuccess of [
    new Date(),
    new Number(1),
    new String('hello'),
    new Boolean(true),
    new Map(),
    new Set(),
    Object.setPrototypeOf(new Map().entries(), null),
    { toJSON: () => [1] },
    { toJSON: () => 'string' },
    { toJSON: () => 42 },
    { toJSON: () => null },
    { toJSON: () => true },
    { toJSON: () => undefined },
  ]) {
    assert.throws(() => success(badSuccess), TypeError);
  }

  const nullProtoOk = Object.assign(Object.create(null), { ok: true });
  assert.deepEqual(success(nullProtoOk), {
    content: [{ type: 'text', text: '{"ok":true}' }],
    structuredContent: nullProtoOk,
  });
});
