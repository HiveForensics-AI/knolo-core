import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  evaluateKnowledgeQueryPolicyV5,
  queryKnowledgeImageV5,
  verifyKnowledgeAuthorizationResultV5,
} from '../dist/index.js';

function buildDeepNestedObject(depth) {
  let node = { leaf: true };
  for (let i = 0; i < depth; i += 1) {
    node = { next: node };
  }
  return node;
}

function buildDeepNestedArray(depth) {
  let node = [1];
  for (let i = 0; i < depth; i += 1) {
    node = [node];
  }
  return node;
}

test('verifyKnowledgeAuthorizationResultV5 fails closed on deeply nested object and array results', () => {
  const policy = {
    version: 1,
    default: 'deny',
    rules: [{ action: 'query', effect: 'allow', principal: 'alice' }],
  };
  const image = createKnowledgeImageV5({
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('hello depth bounded policy'),
        meta: { title: 'Doc 1' },
      },
    ],
  });
  const queryResult = queryKnowledgeImageV5(
    image,
    'FROM * SEARCH "depth" LIMIT 5'
  );
  const validAuth = evaluateKnowledgeQueryPolicyV5(
    image,
    queryResult,
    policy,
    'alice',
    'query'
  );

  // Baseline valid authorization result verifies cleanly.
  verifyKnowledgeAuthorizationResultV5(image, queryResult, policy, validAuth);

  const deepObjectResult = {
    ...validAuth,
    extra: buildDeepNestedObject(15000),
  };
  assert.throws(
    () =>
      verifyKnowledgeAuthorizationResultV5(
        image,
        queryResult,
        policy,
        deepObjectResult
      ),
    (error) =>
      error instanceof Error &&
      !(error instanceof RangeError) &&
      error.message === 'Malformed V5 authorization result.'
  );

  const deepArrayResult = {
    ...validAuth,
    extra: buildDeepNestedArray(15000),
  };
  assert.throws(
    () =>
      verifyKnowledgeAuthorizationResultV5(
        image,
        queryResult,
        policy,
        deepArrayResult
      ),
    (error) =>
      error instanceof Error &&
      !(error instanceof RangeError) &&
      error.message === 'Malformed V5 authorization result.'
  );
});
