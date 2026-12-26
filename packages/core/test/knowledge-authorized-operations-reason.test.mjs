import assert from 'node:assert/strict';
import test from 'node:test';
import { executeKnowledgeAuthorizedOperationV5 } from '../dist/index.js';

const validBoundary = {
  authorize: () => true,
  audit: () => {},
};
const validRequest = { operation: 'commit', actor: 'host-admin' };
const noopMutation = () => 'ok';

test('executeKnowledgeAuthorizedOperationV5 names which boundary hook or request field is wrong', () => {
  assert.throws(
    () =>
      executeKnowledgeAuthorizedOperationV5(null, validRequest, noopMutation),
    /V5 authorized operation boundary is required\. boundary must be an object/
  );
  assert.throws(
    () =>
      executeKnowledgeAuthorizedOperationV5(
        { authorize: 'no', audit: () => {} },
        validRequest,
        noopMutation
      ),
    /V5 authorized operation boundary is required\. boundary\.authorize must be a function\./
  );
  assert.throws(
    () =>
      executeKnowledgeAuthorizedOperationV5(
        { authorize: () => true, audit: null },
        validRequest,
        noopMutation
      ),
    /V5 authorized operation boundary is required\. boundary\.audit must be a function\./
  );
  assert.throws(
    () =>
      executeKnowledgeAuthorizedOperationV5(validBoundary, validRequest, null),
    /V5 authorized operation mutation is required\. mutation must be a function\./
  );
  assert.throws(
    () =>
      executeKnowledgeAuthorizedOperationV5(validBoundary, [], noopMutation),
    /V5 authorized operation request is required\. request must be a plain object\./
  );
  assert.throws(
    () =>
      executeKnowledgeAuthorizedOperationV5(
        validBoundary,
        { operation: 'commit', actor: '  ' },
        noopMutation
      ),
    /V5 authorized operation actor is required\. request\.actor must be a non-empty string\./
  );
  assert.throws(
    () =>
      executeKnowledgeAuthorizedOperationV5(
        validBoundary,
        { operation: 'delete', actor: 'host-admin' },
        noopMutation
      ),
    /V5 authorized operation kind is invalid\. request\.operation must be "commit", "merge", "policy", "authority", or "sync"\./
  );
  assert.throws(
    () =>
      executeKnowledgeAuthorizedOperationV5(
        validBoundary,
        { operation: 'commit', actor: 'host-admin', stateRoot: '' },
        noopMutation
      ),
    /V5 authorized operation stateRoot must be a string\. request\.stateRoot must be a non-empty string when provided\./
  );
  assert.throws(
    () =>
      executeKnowledgeAuthorizedOperationV5(
        validBoundary,
        { operation: 'commit', actor: 'host-admin', planRoot: 42 },
        noopMutation
      ),
    /V5 authorized operation planRoot must be a string\. request\.planRoot must be a non-empty string when provided\./
  );
  assert.throws(
    () =>
      executeKnowledgeAuthorizedOperationV5(
        validBoundary,
        { operation: 'commit', actor: 'host-admin', details: [] },
        noopMutation
      ),
    /V5 authorized operation details must be a record\. request\.details must be a plain object\./
  );
  assert.throws(
    () =>
      executeKnowledgeAuthorizedOperationV5(
        validBoundary,
        { operation: 'commit', actor: 'host-admin', details: { '': 'val' } },
        noopMutation
      ),
    /V5 authorized operation details must contain string values\. request\.details keys must be non-empty strings\./
  );
  assert.throws(
    () =>
      executeKnowledgeAuthorizedOperationV5(
        validBoundary,
        {
          operation: 'commit',
          actor: 'host-admin',
          details: { ticket: 'ok', count: 5 },
        },
        noopMutation
      ),
    /V5 authorized operation details must contain string values\. request\.details\.count must be a string\./
  );
});
