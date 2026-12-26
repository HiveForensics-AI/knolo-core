import test from 'node:test';
import assert from 'node:assert/strict';
import {
  claimKnowledgeExchangeReplayV1,
  createKnowledgeExchangeDecisionV1,
  createKnowledgeExchangeOfferV1,
  createKnowledgeExchangeReceiptV1,
  decodeKnowledgeExchangeOfferV1,
  encodeKnowledgeExchangeOfferV1,
  KnowledgeSyncReplayCacheV1,
  verifyKnowledgeExchangeOfferV1,
} from '../dist/index.js';

const DIGEST = `sha256-${'a'.repeat(64)}`;
const DRAFT = {
  sender: 'team-a',
  recipient: 'team-b',
  artifactKind: 'knowledge-image',
  sha256: 'a'.repeat(64),
  stateRoot: DIGEST,
  sizeBytes: 12,
  algorithm: 'Ed25519',
  nonce: new Uint8Array([1]),
  issuedAt: 1000,
  expiresAt: 2000,
};
const TIME = 'must be a whole number from 0 to 9007199254740991.';

/** The words from which the server of @knolo/exchange picks an HTTP status. */
const STATUS_WORDS =
  /replay|validity window|expired|revoked|mismatch|not an acceptance|signature|keyring/i;

function reasonOf(first, run) {
  let message;
  assert.throws(run, (error) => {
    message = error.message;
    return error instanceof Error;
  });
  assert.ok(message.startsWith(`${first} `), message);
  return message.slice(first.length + 1);
}

function signed(change = {}) {
  return {
    ...createKnowledgeExchangeOfferV1({ ...DRAFT, ...change }),
    signature: new Uint8Array([9]),
  };
}

test('an exchange message with a wrong field says what the field must be', () => {
  const offer = signed();
  const reply = {
    offer,
    decision: 'accept',
    algorithm: 'Ed25519',
    nonce: new Uint8Array([1]),
    issuedAt: 1000,
    expiresAt: 2000,
  };
  const receipt = {
    ...reply,
    role: 'sender',
    verification: 'verified',
    policy: 'default',
  };
  const ascii = 'visible ASCII characters without spaces.';
  const cases = [
    [
      createKnowledgeExchangeOfferV1,
      DRAFT,
      [
        [
          'offer',
          { artifactKind: 'image' },
          'artifactKind must be "knowledge-image".',
        ],
        ['sender', { sender: 'Team A' }, `sender must be 1 to 256 ${ascii}`],
        [
          'recipient',
          { recipient: undefined },
          `recipient must be 1 to 256 ${ascii}`,
        ],
        [
          'sha256',
          { sha256: DIGEST },
          'sha256 must be 64 lowercase hex digits without a prefix.',
        ],
        [
          'stateRoot',
          { stateRoot: undefined },
          'stateRoot must be "sha256-" and 64 lowercase hex digits.',
        ],
        [
          'size',
          { sizeBytes: '12' },
          'sizeBytes must be a whole number from 1 to 9007199254740991.',
        ],
        [
          'namespace',
          { namespace: 'a/b' },
          'namespace must be 1 to 128 ASCII letters, digits or ._:- and start with a letter or digit.',
        ],
        [
          'algorithm',
          { algorithm: undefined },
          'algorithm must be 1 to 32 ASCII letters, digits or .+- and start with a letter or digit.',
        ],
        ['keyId', { keyId: 'my key' }, `keyId must be 1 to 128 ${ascii}`],
        [
          'nonce',
          { nonce: 'abc' },
          'nonce must be a Uint8Array with 1 to 64 bytes.',
        ],
      ],
    ],
    [
      createKnowledgeExchangeDecisionV1,
      reply,
      [
        [
          'decision',
          { decision: 'yes' },
          'decision must be "accept" or "reject".',
        ],
      ],
    ],
    [
      createKnowledgeExchangeReceiptV1,
      receipt,
      [
        ['receipt', { role: 'relay' }, 'role must be "sender" or "recipient".'],
        [
          'receipt',
          { decision: 'yes', verification: 'replay' },
          'decision must be "accept" or "reject".',
        ],
        [
          'receipt',
          { verification: 'ok' },
          'verification must be one of KNOWLEDGE_EXCHANGE_VERIFICATION_CODES_V1.',
        ],
        [
          'policy',
          { policy: 'Default' },
          'policy must be 1 to 64 lowercase ASCII letters, digits or ._:- and start with a letter or digit.',
        ],
      ],
    ],
  ];
  for (const [create, input, wrong] of cases) {
    create(input);
    for (const [label, change, expected] of wrong) {
      const reason = reasonOf(`Malformed V5 exchange ${label}.`, () =>
        create({ ...input, ...change })
      );
      assert.equal(reason, expected);
      assert.doesNotMatch(reason, STATUS_WORDS);
    }
  }
});

test('a wrong keyId or namespace on the wire says what it must be', () => {
  const wire = Buffer.from(
    encodeKnowledgeExchangeOfferV1(signed({ keyId: 'key1', namespace: 'lab1' }))
  ).toString('latin1');
  for (const [good, bad, label, rule] of [
    [
      'key1',
      'my k',
      'keyId',
      'keyId must be 1 to 128 visible ASCII characters',
    ],
    ['lab1', 'a/b1', 'namespace', 'namespace must be 1 to 128 ASCII letters'],
  ]) {
    const changed = Uint8Array.from(
      Buffer.from(wire.replace(good, bad), 'latin1')
    );
    const reason = reasonOf(`Malformed V5 exchange ${label}.`, () =>
      decodeKnowledgeExchangeOfferV1(changed)
    );
    assert.ok(reason.startsWith(rule), reason);
  }
});

test('a refused exchange message says which time is wrong', async () => {
  const window = 'Invalid V5 exchange message window.';
  for (const [change, expected] of [
    [{ issuedAt: '2026-12-25T00:00:00Z' }, `issuedAt ${TIME}`],
    [{ expiresAt: undefined }, `expiresAt ${TIME}`],
    [{ expiresAt: 1000 }, 'expiresAt must be later than issuedAt.'],
  ]) {
    const reason = reasonOf(window, () => signed(change));
    assert.equal(reason, expected);
    assert.doesNotMatch(reason, STATUS_WORDS);
  }

  const outside = 'V5 exchange message is outside its validity window.';
  const span = 'It was issued at 1000 and expires at 2000, and now is';
  const verify = (now) =>
    verifyKnowledgeExchangeOfferV1(signed(), {
      now,
      expectedRecipient: 'team-b',
      resolveKey: () => new Uint8Array([1]),
      verifySignature: () => true,
    });
  await verify(1000);
  for (const [now, expected] of [
    [999, `${span} 999.`],
    [2000, `${span} 2000.`],
    [1500.5, `now ${TIME}`],
    [undefined, `now ${TIME}`],
  ]) {
    await assert.rejects(verify(now), { message: `${outside} ${expected}` });
  }

  const cache = { has: () => false, acceptVerifiedRequest() {} };
  claimKnowledgeExchangeReplayV1(cache, DIGEST, 2000, 1500);
  assert.equal(
    reasonOf(outside, () =>
      claimKnowledgeExchangeReplayV1(cache, DIGEST, '2000', 1500)
    ),
    `expiresAt ${TIME}`
  );
  assert.equal(
    reasonOf(outside, () =>
      claimKnowledgeExchangeReplayV1(cache, DIGEST, 2000, 1500.5)
    ),
    `now ${TIME}`
  );
  // The cache itself refuses an entry that has already ended.
  assert.equal(
    reasonOf(outside, () =>
      claimKnowledgeExchangeReplayV1(
        new KnowledgeSyncReplayCacheV1(),
        DIGEST,
        2000,
        1500000
      )
    ),
    'It expires at 2000, and now is 1500000.'
  );
});
