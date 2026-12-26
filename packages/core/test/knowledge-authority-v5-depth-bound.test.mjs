import test from 'node:test';
import assert from 'node:assert/strict';
import { createKnowledgeImageV5 } from '../dist/knowledge_image_v5.js';
import {
  verifyKnowledgeAuthorityEnvelopeV5,
  verifyKnowledgeAuthorityEnvelopeV5Async,
} from '../dist/knowledge_authority_v5.js';
import { verifyKnowledgeAuthoritySessionWithEd25519 } from '../dist/knowledge_authority_session_v5.js';

const DIGEST_A = 'sha256-' + 'a'.repeat(64);

function makeDeepObject(depth) {
  const root = {};
  let cur = root;
  for (let i = 0; i < depth; i += 1) {
    cur.a = {};
    cur = cur.a;
  }
  return root;
}

function makeDeepArray(depth) {
  let arr = [];
  for (let i = 0; i < depth; i += 1) {
    arr = [arr];
  }
  return arr;
}

const dummyEnvelope = {
  version: 1,
  issuer: 'root',
  subject: 'alice',
  authorizationRoot: DIGEST_A,
  issuedAt: 1,
  expiresAt: 100,
  algorithm: 'Ed25519',
  keyId: 'root-1',
  delegations: [],
  signature: new Uint8Array(64),
};

test('verifyKnowledgeAuthorityEnvelopeV5 rejects deeply nested queryResult and authorization without RangeError', async () => {
  const image = createKnowledgeImageV5({
    actor: 'test:authority',
    objects: [
      {
        kind: 'chunk',
        contentType: 'text/plain',
        body: 'hello',
        meta: { source: 'doc' },
      },
    ],
  });
  const policy = { version: 1, default: 'deny', rules: [] };
  const deepObj = makeDeepObject(15000);
  const deepArr = makeDeepArray(15000);
  const opts = {
    now: 5,
    resolveKey: () => undefined,
    verifySignature: () => false,
  };

  assert.throws(
    () =>
      verifyKnowledgeAuthorityEnvelopeV5(
        image,
        deepObj,
        policy,
        {},
        dummyEnvelope,
        opts
      ),
    (err) =>
      err instanceof Error &&
      !(err instanceof RangeError) &&
      /Malformed V5 query result\./.test(err.message)
  );

  assert.throws(
    () =>
      verifyKnowledgeAuthorityEnvelopeV5(
        image,
        {
          stateRoot: image.stateRoot,
          planRoot: image.stateRoot,
          resultRoot: image.stateRoot,
          items: deepArr,
        },
        policy,
        {},
        dummyEnvelope,
        opts
      ),
    (err) =>
      err instanceof Error &&
      !(err instanceof RangeError) &&
      /Malformed V5 query result\./.test(err.message)
  );

  await assert.rejects(
    () =>
      verifyKnowledgeAuthorityEnvelopeV5Async(
        image,
        deepObj,
        policy,
        {},
        dummyEnvelope,
        opts
      ),
    (err) =>
      err instanceof Error &&
      !(err instanceof RangeError) &&
      /Malformed V5 query result\./.test(err.message)
  );
});

test('verifyKnowledgeAuthoritySessionWithEd25519 rejects deeply nested expression without RangeError', async () => {
  const image = createKnowledgeImageV5({
    actor: 'test:authority-session',
    objects: [
      {
        kind: 'chunk',
        contentType: 'text/plain',
        body: 'hello',
        meta: { source: 'doc' },
      },
    ],
  });
  const policy = { version: 1, default: 'deny', rules: [] };
  const deepExpr = makeDeepObject(15000);

  await assert.rejects(
    () =>
      verifyKnowledgeAuthoritySessionWithEd25519(
        {
          image,
          expression: deepExpr,
          policy,
          envelope: dummyEnvelope,
          now: 5,
        },
        () => undefined
      ),
    (err) =>
      err instanceof Error &&
      !(err instanceof RangeError) &&
      /Malformed V5 authority session expression\./.test(err.message)
  );
});
