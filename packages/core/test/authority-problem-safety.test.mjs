import assert from 'node:assert/strict';
import test from 'node:test';
import {
  authorityProblem,
  authorityWindowProblem,
} from '../dist/utils/authority_problem.js';

test('authorityProblem fails closed on revoked Proxies and throwing traps', () => {
  const revokedDelegations = Proxy.revocable([], {});
  revokedDelegations.revoke();
  assert.equal(
    authorityProblem({ delegations: revokedDelegations.proxy }),
    ' delegations must be an array.'
  );

  const revokedFields = Proxy.revocable({ version: 1 }, {});
  revokedFields.revoke();
  assert.equal(authorityProblem(revokedFields.proxy), '');

  const throwingKeys = new Proxy(
    {},
    {
      ownKeys() {
        throw new Error('ownKeys boom');
      },
    }
  );
  assert.equal(authorityProblem(throwingKeys), '');

  assert.equal(authorityProblem(null), '');
  assert.equal(authorityProblem(undefined), '');
  assert.equal(authorityProblem(42), '');
});

test('authorityProblem ignores Object.prototype keys and unknown fields without leaking', () => {
  assert.equal(authorityProblem({ toString: 'bad' }), '');
  assert.equal(authorityProblem({ constructor: 'bad', valueOf: 123 }), '');
  assert.equal(
    authorityProblem({ hasOwnProperty: false, unknownField: 99 }),
    ''
  );
  assert.equal(
    authorityProblem({ toString: 'bad', version: 2 }),
    ' version must be 1.'
  );

  let unknownReads = 0;
  const withUnknownGetter = Object.defineProperties(
    {},
    {
      unknownField: {
        enumerable: true,
        get() {
          unknownReads += 1;
          throw new Error('should not be read');
        },
      },
      version: {
        enumerable: true,
        value: 1,
      },
    }
  );
  assert.equal(authorityProblem(withUnknownGetter), '');
  assert.equal(unknownReads, 0);

  const withThrowingKnownGetter = Object.defineProperty({}, 'issuer', {
    enumerable: true,
    get() {
      throw new Error('getter boom');
    },
  });
  assert.equal(
    authorityProblem(withThrowingKnownGetter, 'delegations[0].'),
    ' delegations[0].issuer must be a string that is not blank.'
  );
});

test('authorityProblem and authorityWindowProblem reject -0 and guard null-proto and non-string prefix', () => {
  const nullProto = Object.assign(Object.create(null), {
    version: 1,
    now: -0,
  });
  assert.equal(
    authorityProblem(nullProto),
    ` now must be a whole number from 0 to ${Number.MAX_SAFE_INTEGER}.`
  );

  const validNullProto = Object.assign(Object.create(null), {
    version: 1,
    issuer: 'root',
    now: 0,
    delegations: [],
  });
  assert.equal(authorityProblem(validNullProto), '');

  assert.equal(
    authorityWindowProblem(-0, 100, 300),
    ` now must be a whole number from 0 to ${Number.MAX_SAFE_INTEGER}.`
  );
  assert.equal(
    authorityWindowProblem(150, -0, 300),
    ` issuedAt must be a whole number from 0 to ${Number.MAX_SAFE_INTEGER}.`
  );
  assert.equal(
    authorityWindowProblem(150, 100, -0),
    ` expiresAt must be a whole number from 0 to ${Number.MAX_SAFE_INTEGER}.`
  );
  assert.equal(
    authorityWindowProblem(150, 100, 300, null),
    ' It was issued at 100 and expires at 300, and now is 150.'
  );
});

test('authorityProblem handles full envelope field map with revoked Proxy delegations and optional fields', () => {
  const revoked = Proxy.revocable([], {});
  revoked.revoke();
  assert.equal(
    authorityProblem({
      version: 1,
      issuer: 'root',
      subject: 'alice',
      authorizationRoot: 'sha256-' + 'a'.repeat(64),
      keyringRoot: undefined,
      issuedAt: 100,
      expiresAt: 300,
      algorithm: 'Ed25519',
      keyId: undefined,
      delegations: revoked.proxy,
    }),
    ' delegations must be an array.'
  );
  assert.equal(
    authorityProblem({
      version: 1,
      issuer: 'root',
      subject: 'alice',
      authorizationRoot: 'sha256-' + 'a'.repeat(64),
      keyringRoot: 'sha256-' + 'b'.repeat(64),
      issuedAt: 100,
      expiresAt: 300,
      algorithm: 'Ed25519',
      keyId: 'k1',
      delegations: [],
    }),
    ''
  );
});
