import assert from 'node:assert/strict';
import test from 'node:test';
import {
  analyzerProfileDigest,
  resolveAnalyzerProfile,
} from '../dist/analyzer.js';

function assertInvalidProfile(fn) {
  assert.throws(
    fn,
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      err.message === 'Invalid analyzer profile.'
  );
}

test('analyzerProfileDigest rejects Proxy ownKeys duplicate/smuggled keys', () => {
  const valid = resolveAnalyzerProfile('knolo-analyzer/en-technical-v1');
  const duplicateKeysProxy = new Proxy(
    {
      id: valid.id,
      version: valid.version,
      unicode: valid.unicode,
      identifier: valid.identifier,
      exactToken: valid.exactToken,
    },
    {
      ownKeys() {
        return ['id', 'id', 'version', 'unicode', 'identifier', 'exactToken'];
      },
      getOwnPropertyDescriptor(target, prop) {
        if (prop === 'id') {
          return {
            configurable: true,
            enumerable: true,
            value: valid.id,
          };
        }
        return Reflect.getOwnPropertyDescriptor(target, prop);
      },
      get(target, prop, receiver) {
        if (prop === 'pathTokens') return valid.pathTokens;
        return Reflect.get(target, prop, receiver);
      },
    }
  );

  assertInvalidProfile(() => analyzerProfileDigest(duplicateKeysProxy));
});

test('analyzerProfileDigest rejects getter-induced TOCTOU key mutation', () => {
  const valid = resolveAnalyzerProfile('knolo-analyzer/en-technical-v1');
  const mutatingExtra = {
    version: valid.version,
    unicode: valid.unicode,
    identifier: valid.identifier,
    exactToken: valid.exactToken,
    pathTokens: valid.pathTokens,
  };
  Object.defineProperty(mutatingExtra, 'id', {
    enumerable: true,
    configurable: true,
    get() {
      mutatingExtra.extra = 'smuggled';
      return valid.id;
    },
  });
  assertInvalidProfile(() => analyzerProfileDigest(mutatingExtra));

  const mutatingDelete = {
    version: valid.version,
    unicode: valid.unicode,
    identifier: valid.identifier,
    exactToken: valid.exactToken,
    pathTokens: valid.pathTokens,
  };
  Object.defineProperty(mutatingDelete, 'id', {
    enumerable: true,
    configurable: true,
    get() {
      delete mutatingDelete.pathTokens;
      return valid.id;
    },
  });
  assertInvalidProfile(() => analyzerProfileDigest(mutatingDelete));
});

test('analyzerProfileDigest wraps revoked Proxies and hostile throwing getters in Error', () => {
  const valid = resolveAnalyzerProfile('knolo-analyzer/en-technical-v1');
  const { proxy: revoked, revoke } = Proxy.revocable(valid, {});
  revoke();
  assertInvalidProfile(() => analyzerProfileDigest(revoked));

  const hostileError = new Error('boom');
  Object.defineProperty(hostileError, 'message', {
    get() {
      throw new Error('message getter threw');
    },
  });
  const throwingGetter = { ...valid };
  Object.defineProperty(throwingGetter, 'unicode', {
    enumerable: true,
    configurable: true,
    get() {
      throw hostileError;
    },
  });
  assertInvalidProfile(() => analyzerProfileDigest(throwingGetter));

  const throwingOwnKeys = new Proxy(valid, {
    ownKeys() {
      throw 'raw-non-error';
    },
  });
  assertInvalidProfile(() => analyzerProfileDigest(throwingOwnKeys));
});

test('analyzer helpers resist Object.prototype.hasOwnProperty tampering', () => {
  const valid = resolveAnalyzerProfile('knolo-analyzer/en-technical-v1');
  const expectedDigest = analyzerProfileDigest(valid);
  const originalHasOwn = Object.prototype.hasOwnProperty;
  Object.defineProperty(Object.prototype, 'hasOwnProperty', {
    configurable: true,
    writable: true,
    value() {
      throw new Error('tampered hasOwnProperty');
    },
  });
  try {
    const resolved = resolveAnalyzerProfile('knolo-analyzer/en-technical-v1');
    assert.deepEqual(resolved, valid);
    assert.equal(analyzerProfileDigest(resolved), expectedDigest);
    assert.throws(
      () => resolveAnalyzerProfile('toString'),
      /Unknown analyzer profile: toString./
    );
  } finally {
    Object.defineProperty(Object.prototype, 'hasOwnProperty', {
      configurable: true,
      writable: true,
      value: originalHasOwn,
    });
  }
});

test('analyzerProfileDigest rejects non-plain objects and preserves canonical digests', () => {
  const valid = resolveAnalyzerProfile('knolo-analyzer/code-typescript-v1');
  const expectedDigest = analyzerProfileDigest(valid);

  assertInvalidProfile(() => analyzerProfileDigest(new Date()));
  assertInvalidProfile(() => analyzerProfileDigest(new Map()));
  assertInvalidProfile(() => analyzerProfileDigest([]));
  class CustomProfile {}
  assertInvalidProfile(() =>
    analyzerProfileDigest(Object.assign(new CustomProfile(), valid))
  );

  const nullProto = Object.assign(Object.create(null), {
    pathTokens: valid.pathTokens,
    exactToken: valid.exactToken,
    identifier: valid.identifier,
    unicode: valid.unicode,
    version: valid.version,
    id: valid.id,
  });
  assert.equal(analyzerProfileDigest(nullProto), expectedDigest);
});
