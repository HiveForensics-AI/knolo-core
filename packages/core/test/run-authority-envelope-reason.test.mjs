import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import {
  createKnowledgeImageV5,
  createKnowledgeRunV1,
  verifyKnowledgeRunAuthorityV5,
  verifyKnowledgeRunAuthorityV5Async,
} from '../dist/index.js';

const image = createKnowledgeImageV5({
  objects: [{ kind: 'chunk', bytes: Buffer.from('alpha'), meta: {} }],
});
const run = createKnowledgeRunV1({
  agentId: 'agent',
  imageStateRoot: image.stateRoot,
  input: { task: 'run' },
  createdAt: 1,
});
const envelope = {
  version: 1,
  issuer: 'root',
  subject: 'agent',
  runId: run.runId,
  runRoot: run.runRoot,
  imageStateRoot: run.imageStateRoot,
  issuedAt: 100,
  expiresAt: 300,
  algorithm: 'test',
  signature: new Uint8Array([1]),
};
const options = {
  now: 150,
  resolveKey: () => new Uint8Array([1]),
  verifySignature: () => true,
};

async function refused(changed, reason, now = 150) {
  const message = `Malformed or expired V5 run authority envelope. ${reason}`;
  const given = { ...options, now };
  assert.throws(() => verifyKnowledgeRunAuthorityV5(run, changed, given), {
    message,
  });
  await assert.rejects(
    verifyKnowledgeRunAuthorityV5Async(run, changed, given),
    {
      message,
    }
  );
}

test('a refused run authority envelope names the field that is wrong', async () => {
  const optional = { keyId: 'k1', keyringRoot: undefined };
  for (const good of [envelope, { ...envelope, ...optional }]) {
    assert.equal(verifyKnowledgeRunAuthorityV5(run, good, options).valid, true);
  }

  const text = 'must be a string that is not blank.';
  const digest = 'must be "sha256-" and 64 lowercase hex digits.';
  const bytes = 'signature must be a Uint8Array that is not empty.';
  const cases = [
    [{ version: '1' }, 'version must be 1.'],
    [{ issuer: undefined }, `issuer ${text}`],
    [{ subject: ' ' }, `subject ${text}`],
    [{ algorithm: null }, `algorithm ${text}`],
    [{ runId: 'run-1' }, `runId ${digest}`],
    [{ runRoot: run.runRoot.toUpperCase() }, `runRoot ${digest}`],
    [{ imageStateRoot: undefined }, `imageStateRoot ${digest}`],
    [{ keyringRoot: null }, `keyringRoot ${digest}`],
    [{ keyId: '' }, `keyId ${text}`],
    [{ signature: 'ab12' }, bytes],
    [{ signature: new Uint8Array() }, bytes],
  ];
  for (const [change, reason] of cases) {
    await refused({ ...envelope, ...change }, reason);
  }
  await refused([], 'It must be a plain object.');
});

test('a time that is not a whole number is not called expired', async () => {
  const time = 'must be a whole number from 0 to 9007199254740991.';
  // Seconds with a fraction, as in Date.now() / 1000.
  await refused(envelope, `now ${time}`, 150.5);
  await refused(
    { ...envelope, issuedAt: '2026-12-25T00:00:00Z' },
    `issuedAt ${time}`
  );
  await refused({ ...envelope, expiresAt: undefined }, `expiresAt ${time}`);
  for (const now of [100, 299]) {
    const given = { ...options, now };
    assert.ok(verifyKnowledgeRunAuthorityV5(run, envelope, given).valid);
  }
  for (const now of [99, 300]) {
    await refused(
      envelope,
      `It was issued at 100 and expires at 300, and now is ${now}.`,
      now
    );
  }
});

test('signature and key bytes are taken from the array itself, not from its prototype', async () => {
  const foreign = runInNewContext('new Uint8Array([1, 7])');
  const stripped = Object.setPrototypeOf(new Uint8Array([1, 7]), null);
  for (const bytes of [new Uint8Array([1, 7]), foreign, stripped]) {
    const seen = [];
    const given = {
      ...options,
      resolveKey: () => bytes,
      verifySignature: (_algorithm, key, _payload, signature) =>
        seen.push(key, signature) > 0,
    };
    const signed = { ...envelope, signature: bytes };
    const { envelopeRoot } = verifyKnowledgeRunAuthorityV5(run, signed, given);
    const again = await verifyKnowledgeRunAuthorityV5Async(run, signed, given);
    assert.equal(again.envelopeRoot, envelopeRoot);
    for (const copy of seen) {
      assert.deepEqual(copy, new Uint8Array([1, 7]));
      assert.notEqual(copy, bytes);
    }
  }

  const detached = new Uint8Array([1]);
  structuredClone(detached.buffer, { transfer: [detached.buffer] });
  const lookalike = Object.create(Uint8Array.prototype);
  for (const signature of [detached, lookalike, new Uint16Array([1])]) {
    await refused(
      { ...envelope, signature },
      'signature must be a Uint8Array that is not empty.'
    );
  }
  assert.throws(
    () =>
      verifyKnowledgeRunAuthorityV5(run, envelope, {
        ...options,
        resolveKey: () => lookalike,
      }),
    { message: 'V5 run authority signature verification failed.' }
  );
});
