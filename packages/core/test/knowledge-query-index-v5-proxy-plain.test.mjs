import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  createKnowledgeQueryIndexV5,
  queryIndexFromKnowledgeImageV5,
  verifyKnowledgeQueryIndexV5,
} from '../dist/index.js';

const EXPECTED_MSG = 'Malformed or tampered V5 knowledge image.';

test('V5 query index helpers normalize revoked proxies, throwing getters, and non-plain wrappers to deterministic IMAGE_ERROR', () => {
  const image = createKnowledgeImageV5({
    actor: 'query-index-proxy',
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('alpha beta'),
        meta: { tag: 'v1' },
      },
    ],
  });
  const baseline = createKnowledgeQueryIndexV5(image);

  const { proxy: revokedInput, revoke } = Proxy.revocable(image, {});
  revoke();
  assert.throws(
    () => createKnowledgeQueryIndexV5(revokedInput),
    (err) => err instanceof Error && err.message === EXPECTED_MSG
  );
  assert.throws(
    () => verifyKnowledgeQueryIndexV5(revokedInput, baseline),
    (err) => err instanceof Error && err.message === EXPECTED_MSG
  );
  assert.throws(
    () => queryIndexFromKnowledgeImageV5(revokedInput),
    (err) => err instanceof Error && err.message === EXPECTED_MSG
  );

  // Throwing getter on input or nested object must normalize to IMAGE_ERROR.
  const throwingImage = {
    bytes: image.bytes,
    stateRoot: image.stateRoot,
    get objects() {
      throw new TypeError('attacker getter boom');
    },
  };
  assert.throws(
    () => createKnowledgeQueryIndexV5(throwingImage),
    (err) => err instanceof Error && err.message === EXPECTED_MSG
  );

  // Non-plain class instance impersonating KnowledgeImageV5 with own fields is rejected.
  class FakeImage {}
  const fakeInstance = Object.assign(new FakeImage(), {
    bytes: image.bytes,
    stateRoot: image.stateRoot,
    objects: image.objects,
  });
  assert.throws(
    () => createKnowledgeQueryIndexV5(fakeInstance),
    (err) => err instanceof Error && err.message === EXPECTED_MSG
  );
});

test('V5 query index helpers reject prototype-stripped Error and built-ins including spoofed Symbol.toStringTag = Object', () => {
  const image = createKnowledgeImageV5({
    actor: 'query-index-stripped-error',
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('alpha beta'),
        meta: { tag: 'v1' },
      },
    ],
  });
  const baseline = createKnowledgeQueryIndexV5(image);

  const makeHostileImage = (carrier) => {
    Object.assign(carrier, {
      bytes: image.bytes,
      stateRoot: image.stateRoot,
      objects: image.objects,
    });
    return carrier;
  };

  const strippedErr = makeHostileImage(
    Object.setPrototypeOf(new Error('x'), null)
  );
  const spoofedErr = makeHostileImage(
    Object.setPrototypeOf(new Error('x'), null)
  );
  Object.defineProperty(spoofedErr, Symbol.toStringTag, { value: 'Object' });
  const frozenFnSpoofedErr = Object.freeze(
    Object.assign(
      makeHostileImage(Object.setPrototypeOf(new Error('x'), null)),
      {
        [Symbol.toStringTag]: 'Object',
        hook: () => {},
      }
    )
  );
  const strippedMap = makeHostileImage(Object.setPrototypeOf(new Map(), null));
  Object.defineProperty(strippedMap, Symbol.toStringTag, { value: 'Object' });

  for (const bad of [
    strippedErr,
    spoofedErr,
    frozenFnSpoofedErr,
    strippedMap,
  ]) {
    assert.throws(
      () => createKnowledgeQueryIndexV5(bad),
      (err) => err instanceof Error && err.message === EXPECTED_MSG
    );
    assert.throws(
      () => verifyKnowledgeQueryIndexV5(bad, baseline),
      (err) => err instanceof Error && err.message === EXPECTED_MSG
    );
    assert.throws(
      () => queryIndexFromKnowledgeImageV5(bad),
      (err) => err instanceof Error && err.message === EXPECTED_MSG
    );
  }
});
