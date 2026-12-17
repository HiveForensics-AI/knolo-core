import assert from 'node:assert/strict';
import test from 'node:test';
import { executeKnowledgeAuthorizedOperationV5 } from '../dist/index.js';

test('executeKnowledgeAuthorizedOperationV5 rejects prototype-inherited fields, blank actors, and non-plain records', () => {
  let mutated = false;
  const audits = [];
  const boundary = {
    authorize: () => true,
    audit: (event) => audits.push(event),
  };

  assert.throws(
    () =>
      executeKnowledgeAuthorizedOperationV5(
        boundary,
        Object.create({ operation: 'commit', actor: 'host-admin' }),
        () => {
          mutated = true;
          return 'ok';
        }
      ),
    /request|actor|operation/i
  );

  assert.throws(
    () =>
      executeKnowledgeAuthorizedOperationV5(
        boundary,
        { operation: 'commit', actor: '   ' },
        () => {
          mutated = true;
          return 'ok';
        }
      ),
    /actor/i
  );

  assert.throws(
    () =>
      executeKnowledgeAuthorizedOperationV5(
        boundary,
        {
          operation: 'commit',
          actor: 'host-admin',
          details: Object.create({ reason: 'inherited' }),
        },
        () => {
          mutated = true;
          return 'ok';
        }
      ),
    /details/i
  );

  assert.equal(mutated, false);
  assert.equal(audits.length, 0);
});

test('executeKnowledgeAuthorizedOperationV5 snapshots request fields before authorize so audit cannot be tampered with', () => {
  const audits = [];
  const request = {
    operation: 'policy',
    actor: 'host-admin',
    details: { reason: 'rotate' },
  };
  const result = executeKnowledgeAuthorizedOperationV5(
    {
      authorize: (seen) => {
        // Mutating either the passed copy or original request must not alter audited event
        seen.actor = 'spoofed-copy';
        request.actor = 'spoofed-original';
        request.operation = 'sync';
        request.details.reason = 'tampered';
        return true;
      },
      audit: (event) => audits.push(event),
    },
    request,
    () => 'applied'
  );

  assert.equal(result, 'applied');
  assert.equal(audits.length, 1);
  assert.equal(audits[0].actor, 'host-admin');
  assert.equal(audits[0].operation, 'policy');
  assert.deepEqual(audits[0].details, { reason: 'rotate' });
  assert.equal(audits[0].allowed, true);
});
