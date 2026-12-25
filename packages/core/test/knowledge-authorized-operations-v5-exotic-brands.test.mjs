import assert from 'node:assert/strict';
import test from 'node:test';

import { executeKnowledgeAuthorizedOperationV5 } from '../dist/index.js';

function attachProps(target, props, proto = null) {
  Object.setPrototypeOf(target, proto);
  for (const [key, value] of Object.entries(props)) {
    Object.defineProperty(target, key, {
      value,
      enumerable: true,
      configurable: true,
      writable: true,
    });
  }
  return target;
}

const VALID_BOUNDARY = {
  authorize: () => true,
  audit: () => {},
};

const VALID_REQUEST = {
  operation: 'commit',
  actor: 'alice',
  details: { reason: 'sync' },
};

test('executeKnowledgeAuthorizedOperationV5 rejects prototype-stripped exotic built-ins for request and details', () => {
  const exoticReq = attachProps(new Map(), VALID_REQUEST);
  assert.throws(
    () =>
      executeKnowledgeAuthorizedOperationV5(
        VALID_BOUNDARY,
        exoticReq,
        () => 'ok'
      ),
    /V5 authorized operation request is required/
  );

  const exoticErrReq = attachProps(
    new Error('boom'),
    VALID_REQUEST,
    Object.prototype
  );
  Object.defineProperty(exoticErrReq, Symbol.toStringTag, {
    value: 'Object',
    enumerable: false,
    configurable: true,
  });
  assert.throws(
    () =>
      executeKnowledgeAuthorizedOperationV5(
        VALID_BOUNDARY,
        exoticErrReq,
        () => 'ok'
      ),
    /V5 authorized operation request is required/
  );

  const exoticDetails = attachProps(new Date(), { reason: 'sync' });
  assert.throws(
    () =>
      executeKnowledgeAuthorizedOperationV5(
        VALID_BOUNDARY,
        { operation: 'commit', actor: 'alice', details: exoticDetails },
        () => 'ok'
      ),
    /V5 authorized operation details must be a record/
  );
});

test('executeKnowledgeAuthorizedOperationV5 still accepts null-prototype request and details', () => {
  const req = Object.assign(Object.create(null), {
    operation: 'commit',
    actor: 'alice',
    details: Object.assign(Object.create(null), { reason: 'sync' }),
  });
  const result = executeKnowledgeAuthorizedOperationV5(
    VALID_BOUNDARY,
    req,
    () => 'done'
  );
  assert.equal(result, 'done');
});

function strippedWeak(extra = {}) {
  return [new WeakRef({}), new FinalizationRegistry(() => {})].map((value) =>
    Object.assign(Object.setPrototypeOf(value, Object.prototype), extra)
  );
}

function revokedProxy() {
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  return proxy;
}

test('rejects prototype-stripped weak built-ins and revoked proxies', () => {
  for (const bad of [...strippedWeak(VALID_REQUEST), revokedProxy()]) {
    assert.throws(
      () =>
        executeKnowledgeAuthorizedOperationV5(VALID_BOUNDARY, bad, () => 'ok'),
      (err) => !/revoked|is not a function/i.test(err.message)
    );
  }
});
