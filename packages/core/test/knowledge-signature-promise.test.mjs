import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyKnowledgeKeyRotationV5,
  createKnowledgeImageV5,
  createKnowledgeRunV1,
  createKnowledgeSyncRequestV1,
  createKnowledgeSyncResponseV1,
  createKnowledgeSyncSummaryV1,
  evaluateKnowledgeQueryPolicyV5,
  KnowledgeSyncReplayCacheV1,
  queryKnowledgeImageV5,
  verifyKnowledgeAuthorityEnvelopeV5,
  verifyKnowledgeKeyRotationV5,
  verifyKnowledgeRunAuthorityV5,
  verifyKnowledgeSyncExchangeV5,
  verifyKnowledgeSyncRequestV5,
  verifyKnowledgeSyncResponseV5,
} from '../dist/index.js';

const HINT =
  ' verifySignature returned a Promise: use the Async version of this function.';
const publicKey = new Uint8Array(32).fill(7);
const signature = new Uint8Array(64).fill(9);
const keyringRoot = `sha256-${'a'.repeat(64)}`;
const signed = { version: 1, algorithm: 'Ed25519', signature };
const window = { issuedAt: 10, expiresAt: 30 };

const policy = {
  version: 1,
  default: 'deny',
  rules: [{ effect: 'allow', action: 'query', principal: 'alice' }],
};
const image = createKnowledgeImageV5({
  policy,
  objects: [
    { kind: 'chunk', bytes: new TextEncoder().encode('alpha'), meta: {} },
  ],
});
const query = queryKnowledgeImageV5(image, 'FROM chunk SEARCH "alpha"');
const authorization = evaluateKnowledgeQueryPolicyV5(
  image,
  query,
  policy,
  'alice'
);
const envelope = {
  ...signed,
  ...window,
  issuer: 'root',
  subject: 'alice',
  authorizationRoot: authorization.authorizationRoot,
  delegations: [],
};

const keyring = {
  version: 1,
  sequence: 0,
  keys: [
    {
      version: 1,
      principal: 'root',
      keyId: 'root-1',
      algorithm: 'Ed25519',
      publicKey,
      notBefore: 0,
    },
  ],
  rotations: [],
};
const rotation = {
  ...signed,
  ...window,
  kind: 'key-rotation',
  issuer: 'root',
  issuerKeyId: 'root-1',
  principal: 'root',
  previousKeyId: 'root-1',
  keyId: 'root-2',
  publicKey: new Uint8Array(32).fill(8),
  notBefore: 10,
};

const run = createKnowledgeRunV1({
  agentId: 'agent',
  imageStateRoot: image.stateRoot,
  input: { task: 'run' },
  createdAt: 1,
});
const runEnvelope = {
  ...signed,
  ...window,
  issuer: 'root',
  subject: 'agent',
  runId: run.runId,
  runRoot: run.runRoot,
  imageStateRoot: run.imageStateRoot,
  keyringRoot,
  keyId: 'root-1',
};

const summary = createKnowledgeSyncSummaryV1(image, keyringRoot);
const request = {
  ...createKnowledgeSyncRequestV1({
    ...window,
    version: 1,
    kind: 'sync-request',
    sender: 'local',
    summary,
    wantObjectIds: [],
    wantEventIds: [],
    algorithm: 'Ed25519',
    keyId: 'local-1',
    keyringRoot,
    nonce: Uint8Array.from([1, 2, 3, 4]),
  }),
  signature,
};
const response = {
  ...createKnowledgeSyncResponseV1({
    ...window,
    request,
    version: 1,
    kind: 'sync-response',
    responder: 'peer',
    summary,
    relation: 'equal',
    objectIds: [],
    eventIds: [],
    algorithm: 'Ed25519',
    keyId: 'peer-1',
    keyringRoot,
  }),
  signature,
};

const checks = [
  [
    'V5 authority signature verification failed for root.',
    ({ expectedKeyringRoot, ...options }) =>
      verifyKnowledgeAuthorityEnvelopeV5(
        image,
        query,
        policy,
        authorization,
        envelope,
        options
      ),
  ],
  [
    'V5 key rotation signature verification failed.',
    (options) => verifyKnowledgeKeyRotationV5(keyring, rotation, options),
  ],
  [
    'V5 key rotation signature verification failed.',
    (options) => applyKnowledgeKeyRotationV5(keyring, rotation, options),
  ],
  [
    'V5 run authority signature verification failed.',
    (options) => verifyKnowledgeRunAuthorityV5(run, runEnvelope, options),
  ],
  [
    'V5 sync request signature verification failed.',
    (options) => verifyKnowledgeSyncRequestV5(request, options),
  ],
  [
    'V5 sync response signature verification failed.',
    (options) => verifyKnowledgeSyncResponseV5(request, response, options),
  ],
  [
    'V5 sync request signature verification failed.',
    (options) =>
      verifyKnowledgeSyncExchangeV5(request, response, {
        ...options,
        replayCache: new KnowledgeSyncReplayCacheV1(),
      }),
  ],
];

function optionsWith(verifySignature) {
  return {
    now: 20,
    expectedKeyringRoot: keyringRoot,
    resolveKey: () => publicKey,
    verifySignature,
  };
}

test('a synchronous signature check says that verifySignature returned a Promise', async () => {
  for (const [message, check] of checks) {
    check(optionsWith(() => true));
    for (const verifySignature of [
      async () => true,
      async () => false,
      async () => {
        throw new Error('unknown key');
      },
      () => ({ then() {} }),
      () => ({
        async then() {
          throw new Error('no key store');
        },
      }),
    ]) {
      assert.throws(() => check(optionsWith(verifySignature)), {
        message: message + HINT,
      });
    }
  }
  // A rejection that nobody handles would fail this test in the next turn.
  await new Promise((resolve) => setImmediate(resolve));
});

test('every other answer than true keeps the message of a wrong signature', () => {
  const unreadable = {
    get then() {
      throw new Error('no');
    },
  };
  for (const [message, check] of checks) {
    for (const answer of [false, undefined, null, 1, 'true', {}, unreadable]) {
      assert.throws(() => check(optionsWith(() => answer)), { message });
    }
  }
});
