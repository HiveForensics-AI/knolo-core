import assert from 'node:assert/strict';
import test from 'node:test';
import { executeKnowledgeAuthorizedOperationV5 } from '../dist/index.js';

test('executeKnowledgeAuthorizedOperationV5 rejects blank actors and non-string or blank optional roots', () => {
  let mutated = false;
  const audits = [];
  const boundary = {
    authorize: () => true,
    audit: (event) => audits.push(event),
  };

  for (const actor of ['', '   ', '\t\n']) {
    assert.throws(
      () =>
        executeKnowledgeAuthorizedOperationV5(
          boundary,
          { operation: 'commit', actor },
          () => {
            mutated = true;
            return 'ok';
          }
        ),
      /actor/i
    );
  }

  for (const stateRoot of ['', '   ', 123, null, {}]) {
    assert.throws(
      () =>
        executeKnowledgeAuthorizedOperationV5(
          boundary,
          { operation: 'commit', actor: 'host-admin', stateRoot },
          () => {
            mutated = true;
            return 'ok';
          }
        ),
      /stateRoot/i
    );
  }

  for (const planRoot of ['', '   ', 456, null, []]) {
    assert.throws(
      () =>
        executeKnowledgeAuthorizedOperationV5(
          boundary,
          { operation: 'commit', actor: 'host-admin', planRoot },
          () => {
            mutated = true;
            return 'ok';
          }
        ),
      /planRoot/i
    );
  }

  assert.equal(mutated, false);
  assert.equal(audits.length, 0);
});

test('executeKnowledgeAuthorizedOperationV5 preserves valid optional stateRoot and planRoot values', () => {
  const seen = [];
  const audits = [];
  const stateRoot = `sha256-${'a'.repeat(64)}`;
  const planRoot = `sha256-${'b'.repeat(64)}`;

  const result = executeKnowledgeAuthorizedOperationV5(
    {
      authorize: (req) => {
        seen.push(req);
        return true;
      },
      audit: (event) => audits.push(event),
    },
    {
      operation: 'commit',
      actor: 'host-admin',
      stateRoot,
      planRoot,
    },
    () => 'committed'
  );

  assert.equal(result, 'committed');
  assert.equal(seen.length, 1);
  assert.equal(seen[0].stateRoot, stateRoot);
  assert.equal(seen[0].planRoot, planRoot);
  assert.equal(audits.length, 1);
  assert.equal(audits[0].stateRoot, stateRoot);
  assert.equal(audits[0].planRoot, planRoot);
  assert.equal(audits[0].allowed, true);
});
