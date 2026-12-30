import assert from 'node:assert/strict';
import test from 'node:test';
import { POST, truncateSnippet } from '../template/app/api/chat/route.js';

const NOOP = () => {};

test('truncateSnippet handles non-strings, invalid limits including -0, and UTF-16 surrogate pairs cleanly', () => {
  assert.equal(truncateSnippet(null, 10), '');
  assert.equal(truncateSnippet('hello', 0), '');
  assert.equal(truncateSnippet('hello', -0), '');
  assert.equal(truncateSnippet('hello', -5), '');
  assert.equal(truncateSnippet('hello', 1.5), '');
  assert.equal(truncateSnippet('hello', Number.NaN), '');
  assert.equal(truncateSnippet('hello', Number.POSITIVE_INFINITY), '');
  assert.equal(truncateSnippet('a\u{1F680}b', 2), 'a');
  assert.equal(truncateSnippet('a\u{1F680}b', 3), 'a\u{1F680}');
});

test('POST rejects malformed requests, oversized messages, NUL/lone surrogates, custom protos, throwing getters, and exotic bodies', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const resNull = await POST(null);
    assert.equal(resNull.status, 400);

    const revokedReq = Proxy.revocable(
      {
        async json() {
          return { message: 'ok' };
        },
      },
      {}
    );
    revokedReq.revoke();
    assert.equal((await POST(revokedReq.proxy)).status, 400);

    const throwingReq = {
      get json() {
        throw new Error('boom');
      },
    };
    assert.equal((await POST(throwingReq)).status, 400);

    const resBadJson = await POST({
      async json() {
        throw new SyntaxError('bad');
      },
    });
    assert.equal(resBadJson.status, 400);

    const inheritedBody = Object.create({ message: 'leaked' });
    const customProtoBody = Object.assign(Object.create({ tag: 1 }), {
      message: 'ok',
    });
    const throwingMsgBody = Object.defineProperty({}, 'message', {
      enumerable: true,
      get() {
        throw new Error('getter-boom');
      },
    });
    for (const bad of [inheritedBody, customProtoBody, throwingMsgBody]) {
      const res = await POST({
        async json() {
          return bad;
        },
      });
      assert.equal(res.status, 400);
    }

    const revokedBody = Proxy.revocable({ message: 'ok' }, {});
    revokedBody.revoke();
    assert.equal(
      (
        await POST({
          async json() {
            return revokedBody.proxy;
          },
        })
      ).status,
      400
    );

    // Revoke right after Promise assimilation reads `.then` so isPlainBody receives a revoked Proxy.
    let selfRevoking;
    selfRevoking = Proxy.revocable(
      { message: 'ok' },
      {
        get(target, prop, receiver) {
          if (prop === 'then') {
            selfRevoking.revoke();
            return undefined;
          }
          return Reflect.get(target, prop, receiver);
        },
      }
    );
    const resSelfRevoked = await POST({
      async json() {
        return selfRevoking.proxy;
      },
    });
    assert.equal(resSelfRevoked.status, 400);
    assert.equal((await resSelfRevoked.json()).error, 'message is required');

    const withMsg = (obj) => Object.assign(obj, { message: 'ok' });
    const strip = (obj) => withMsg(Object.setPrototypeOf(obj, null));
    const rejected = Promise.reject(new Error('probe'));
    rejected.catch(NOOP);
    const badCtorPromise = Object.assign(
      Object.setPrototypeOf(Promise.resolve(1), null),
      { constructor: 123, message: 'ok' }
    );
    const tagSpoofedError = withMsg(
      Object.defineProperty(
        Object.setPrototypeOf(new Error('y'), null),
        Symbol.toStringTag,
        { value: 'Object', configurable: true }
      )
    );
    const exotics = [
      strip(new Error('x')),
      tagSpoofedError,
      strip(new Date()),
      strip(/re/),
      strip(new Map()),
      strip(new Set()),
      strip(new WeakMap()),
      strip(new WeakSet()),
      strip(new ArrayBuffer(4)),
      strip(new Uint8Array(4)),
      strip(new DataView(new ArrayBuffer(4))),
      strip(new WeakRef({})),
      strip(new FinalizationRegistry(NOOP)),
      strip(Promise.resolve(1)),
      strip(rejected),
      badCtorPromise,
      strip(new URL('https://example.com')),
      strip(new URLSearchParams('a=1')),
      strip(new AbortController().signal),
      strip(new String('x')),
      strip(new Number(1)),
      strip(new Boolean(true)),
    ];
    for (const exotic of exotics) {
      const res = await POST({
        async json() {
          return exotic;
        },
      });
      assert.equal(res.status, 400);
      const data = await res.json();
      assert.equal(data.error, 'message is required');
    }

    for (const badMsg of [
      'hello\0world',
      'bad\uD800surrogate',
      'bad\uDC00surrogate',
      'a'.repeat(4097),
      `${' '.repeat(4097)}hi`,
    ]) {
      const res = await POST({
        async json() {
          return { message: badMsg };
        },
      });
      assert.equal(res.status, 400);
    }

    // Null-prototype plain object is accepted as a valid body (reaches missing-pack check).
    const nullProtoBody = Object.assign(Object.create(null), {
      message: 'valid query',
    });
    const resNullProto = await POST({
      async json() {
        return nullProtoBody;
      },
    });
    assert.equal(resNullProto.status, 400);
    const nullProtoData = await resNullProto.json();
    assert.match(nullProtoData.error, /Knowledge pack not found/);

    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
