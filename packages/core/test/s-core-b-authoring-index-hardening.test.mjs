import assert from 'node:assert/strict';
import test from 'node:test';
import {
  produceCegSource,
  rebuildCegSource,
} from '../dist/experimental/kar/authoring/index.js';

test('produceCegSource and rebuildCegSource reject prototype-stripped exotic built-ins, spoofed toStringTag, and arguments', async () => {
  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  strippedError.concepts = { alpha: {} };

  const tagSpoofedError = Object.setPrototypeOf(new Error('x'), null);
  Object.defineProperty(tagSpoofedError, Symbol.toStringTag, {
    value: 'Object',
  });
  tagSpoofedError.concepts = { alpha: {} };

  const protoTagSpoofedError = Object.setPrototypeOf(
    new Error('x'),
    Object.create(null, { [Symbol.toStringTag]: { value: 'Object' } })
  );
  protoTagSpoofedError.concepts = { alpha: {} };

  const argsObj = (function () {
    return arguments;
  })();
  argsObj.concepts = { alpha: {} };

  const exotics = [
    strippedError,
    tagSpoofedError,
    protoTagSpoofedError,
    argsObj,
    Object.setPrototypeOf(new Date(), null),
    Object.setPrototypeOf(new Map(), null),
    Object.setPrototypeOf(new Set(), null),
    Object.setPrototypeOf(Promise.resolve(), null),
    Object.setPrototypeOf(new WeakRef({}), null),
  ];

  for (const exotic of exotics) {
    const res = await produceCegSource({
      id: 'p',
      version: '1',
      async produce() {
        return exotic;
      },
    });
    assert.equal(
      res.diagnostics.some((d) => d.code === 'CEG_SOURCE_INVALID'),
      true
    );

    const rb = rebuildCegSource(exotic);
    assert.equal(rb.compilation.ok, false);
    assert.equal(rb.compilation.diagnostics[0].code, 'CEG_SOURCE_INVALID');

    await assert.rejects(
      () =>
        produceCegSource(
          {
            id: 'p',
            version: '1',
            async produce() {
              return {};
            },
          },
          exotic
        ),
      TypeError
    );
  }

  // Cross-realm plain output remains accepted.
  const crossRes = await produceCegSource({
    id: 'p',
    version: '1',
    async produce() {
      return Object.assign(Object.create(null), {
        concepts: Object.assign(Object.create(null), {
          beta: Object.create(null),
        }),
      });
    },
  });
  assert.equal(crossRes.diagnostics.length, 0);
  assert.deepEqual(Object.keys(crossRes.source.concepts), ['beta']);
});

test('produceCegSource invokes produce via Reflect.apply and fails closed on throwing getters and revoked Proxies', async () => {
  let spoofCallRan = false;
  const produceFn = async function () {
    return { concepts: { ok: {} } };
  };
  produceFn.call = () => {
    spoofCallRan = true;
    return { concepts: { hijacked: {} } };
  };
  const res = await produceCegSource({
    id: 'p',
    version: '1',
    produce: produceFn,
  });
  assert.equal(spoofCallRan, false);
  assert.deepEqual(Object.keys(res.source.concepts), ['ok']);

  // Throwing getter on produced record returns CEG_SOURCE_INVALID instead of uncaught throw.
  const throwingOutput = {};
  Object.defineProperty(throwingOutput, 'concepts', {
    enumerable: true,
    get() {
      throw new Error('getter boom');
    },
  });
  const resThrow = await produceCegSource({
    id: 'p',
    version: '1',
    async produce() {
      return throwingOutput;
    },
  });
  assert.equal(resThrow.diagnostics[0].code, 'CEG_SOURCE_INVALID');

  // Revoked Proxy producer throws TypeError; throwing rebuild input returns diagnostic.
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();
  await assert.rejects(() => produceCegSource(revoked), TypeError);

  const throwingRebuild = {};
  Object.defineProperty(throwingRebuild, 'source', {
    enumerable: true,
    get() {
      throw new Error('rebuild getter boom');
    },
  });
  const rb = rebuildCegSource(throwingRebuild);
  assert.equal(rb.compilation.ok, false);
  assert.equal(rb.compilation.diagnostics[0].code, 'CEG_SOURCE_INVALID');
});
