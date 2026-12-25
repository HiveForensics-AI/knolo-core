import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import {
  authorityEnvelopePayloadV1,
  createKnowledgeImageV5,
  evaluateKnowledgeQueryPolicyV5,
  queryKnowledgeImageV5,
  verifyKnowledgeAuthorityEnvelopeWithEd25519,
  verifyKnowledgeAuthoritySessionWithEd25519,
} from '../dist/index.js';

const TIME = 'must be a whole number from 0 to 9007199254740991.';
const TEXT = 'must be a string that is not blank.';
const BYTES = 'signature must be a Uint8Array that is not empty.';

const policy = {
  version: 1,
  default: 'deny',
  rules: [{ effect: 'allow', action: 'query', principal: 'alice' }],
};
const image = createKnowledgeImageV5({
  actor: 'host',
  sequence: 1,
  policy,
  objects: [{ kind: 'chunk', bytes: Buffer.from('alpha'), meta: {} }],
});
const expression = 'FROM chunk SEARCH "alpha"';
const query = queryKnowledgeImageV5(image, expression);
const authorization = evaluateKnowledgeQueryPolicyV5(
  image,
  query,
  policy,
  'alice'
);
const pair = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, [
  'sign',
  'verify',
]);
const publicKey = new Uint8Array(
  await webcrypto.subtle.exportKey('raw', pair.publicKey)
);
const keyring = {
  keys: [{ principal: 'root', keyId: 'k1', publicKey, notBefore: 0 }],
};
const unsigned = {
  version: 1,
  issuer: 'root',
  subject: 'alice',
  authorizationRoot: authorization.authorizationRoot,
  issuedAt: 100,
  expiresAt: 300,
  algorithm: 'Ed25519',
  keyId: 'k1',
  delegations: [],
};
const envelope = {
  ...unsigned,
  signature: new Uint8Array(
    await webcrypto.subtle.sign(
      { name: 'Ed25519' },
      pair.privateKey,
      authorityEnvelopePayloadV1(unsigned)
    )
  ),
};
const delegation = {
  version: 1,
  delegator: 'root',
  delegatee: 'helper',
  action: 'query',
  issuedAt: 100,
  expiresAt: 300,
  algorithm: 'Ed25519',
  signature: new Uint8Array([1]),
};

const verify = (changes, now = 150) =>
  verifyKnowledgeAuthorityEnvelopeWithEd25519(
    image,
    query,
    policy,
    authorization,
    { ...envelope, ...changes },
    keyring,
    now
  );
const session = (changes, now = 150) =>
  verifyKnowledgeAuthoritySessionWithEd25519(
    {
      image,
      expression,
      policy,
      envelope: { ...envelope, ...changes },
      now,
    },
    () => keyring
  );

test('a refused envelope names the field that is wrong', async () => {
  assert.equal((await verify({})).valid, true);
  assert.equal((await session({})).authority.valid, true);

  const cases = [
    [{ version: 2 }, 'version must be 1.'],
    [{ subject: ' ' }, `subject ${TEXT}`],
    [{ algorithm: undefined }, `algorithm ${TEXT}`],
    [{ keyId: 7 }, `keyId ${TEXT}`],
    [{ delegations: undefined }, 'delegations must be an array.'],
    [{ signature: 'ab12' }, BYTES],
    [{ signature: new Uint8Array() }, BYTES],
    [
      { delegations: [delegation, { ...delegation, delegatee: null }] },
      `delegations[1].delegatee ${TEXT}`,
      'Malformed V5 delegation.',
    ],
    [
      { delegations: [{ ...delegation, signature: 'ab12' }] },
      `delegations[0].${BYTES}`,
      'Malformed V5 delegation.',
    ],
    [
      { delegations: [{ ...delegation, action: 'write' }] },
      'delegations[0].action must be "query" or "read".',
      'V5 delegation is invalid for this action or time.',
    ],
  ];
  for (const [changes, reason, error] of cases) {
    await assert.rejects(verify(changes), {
      message: `${error ?? 'Malformed V5 authority envelope.'} ${reason}`,
    });
    await assert.rejects(session(changes), {
      message: `Malformed V5 authority session envelope. ${reason}`,
    });
  }
});

test('a delegation for another action names the action that is needed', async () => {
  await assert.rejects(
    verify({ delegations: [{ ...delegation, action: 'read' }] }),
    {
      message:
        'V5 delegation is invalid for this action or time.' +
        ' delegations[0].action must be "query", as in the authorization.',
    }
  );
});

test('a time that is not a whole number is not called expired', async () => {
  const outside = 'V5 authority envelope is outside its validity window.';
  // Seconds with a fraction, as in Date.now() / 1000.
  await assert.rejects(verify({}, 150.5), {
    message: `${outside} now ${TIME}`,
  });
  await assert.rejects(session({}, 150.5), {
    message: `Malformed V5 authority session now. now ${TIME}`,
  });
  const text = { issuedAt: '2026-12-25T00:00:00Z' };
  await assert.rejects(verify(text), {
    message: `${outside} issuedAt ${TIME}`,
  });
  assert.throws(() => authorityEnvelopePayloadV1({ ...unsigned, ...text }), {
    message: `Malformed V5 authority envelope. issuedAt ${TIME}`,
  });
  const revoked = Proxy.revocable([], {});
  revoked.revoke();
  for (const delegations of [[], revoked.proxy]) {
    assert.throws(
      () =>
        authorityEnvelopePayloadV1({
          ...unsigned,
          keyringRoot: null,
          delegations,
        }),
      {
        message:
          'Malformed V5 authority envelope. keyringRoot must be "sha256-" and 64 lowercase hex digits.',
      }
    );
  }
  // Milliseconds where the envelope has seconds.
  await assert.rejects(verify({}, 150_000), {
    message: `${outside} It was issued at 100 and expires at 300, and now is 150000.`,
  });
  await assert.rejects(
    verify({ delegations: [{ ...delegation, expiresAt: 120 }] }),
    {
      message:
        'V5 delegation is invalid for this action or time.' +
        ' delegations[0] was issued at 100 and expires at 120, and now is 150.',
    }
  );
});

test('the reason comes from the values that were checked', async () => {
  let reads = 0;
  const changing = Object.defineProperty({ ...envelope }, 'subject', {
    enumerable: true,
    get: () => (++reads === 1 ? '' : 'alice'),
  });
  await assert.rejects(
    verifyKnowledgeAuthorityEnvelopeWithEd25519(
      image,
      query,
      policy,
      authorization,
      changing,
      keyring,
      150
    ),
    { message: `Malformed V5 authority envelope. subject ${TEXT}` }
  );
  assert.equal(reads, 1);
});
