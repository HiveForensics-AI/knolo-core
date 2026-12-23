import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { executeKnowledgeAuthorizedOperationV5 } from '../dist/index.js';

function makeBoundary() {
  const audited = [];
  return {
    audited,
    boundary: {
      authorize: () => true,
      audit: (event) => audited.push(event),
    },
  };
}

test('executeKnowledgeAuthorizedOperationV5 rejects prototype-stripped exotic built-ins in request and details while accepting cross-realm plain objects', () => {
  const { boundary } = makeBoundary();

  const strippedError = Object.assign(new Error('x'), {
    operation: 'commit',
    actor: 'admin',
  });
  Object.setPrototypeOf(strippedError, null);

  const tagSpoofedError = Object.assign(new Error('x'), {
    operation: 'commit',
    actor: 'admin',
  });
  Object.setPrototypeOf(tagSpoofedError, null);
  Object.defineProperty(tagSpoofedError, Symbol.toStringTag, {
    value: 'Object',
    configurable: true,
  });

  const argsObj = Object.assign(
    (function () {
      return arguments;
    })(),
    { operation: 'commit', actor: 'admin' }
  );

  const weakRefObj = Object.assign(new WeakRef({}), {
    operation: 'commit',
    actor: 'admin',
  });
  Object.setPrototypeOf(weakRefObj, null);

  const dateObj = Object.assign(new Date(), {
    operation: 'commit',
    actor: 'admin',
  });
  Object.setPrototypeOf(dateObj, null);

  for (const exotic of [
    strippedError,
    tagSpoofedError,
    argsObj,
    weakRefObj,
    dateObj,
  ]) {
    assert.throws(
      () => executeKnowledgeAuthorizedOperationV5(boundary, exotic, () => 'ok'),
      /request is required/i
    );
  }

  const strippedDetails = Object.assign(new Error('d'), { req: '1' });
  Object.setPrototypeOf(strippedDetails, null);
  const tagSpoofedDetails = Object.assign(new Error('d'), { req: '1' });
  Object.setPrototypeOf(tagSpoofedDetails, null);
  Object.defineProperty(tagSpoofedDetails, Symbol.toStringTag, {
    value: 'Object',
    configurable: true,
  });

  for (const badDetails of [strippedDetails, tagSpoofedDetails, new Map()]) {
    assert.throws(
      () =>
        executeKnowledgeAuthorizedOperationV5(
          boundary,
          { operation: 'commit', actor: 'admin', details: badDetails },
          () => 'ok'
        ),
      /details must be a record/i
    );
  }

  // Cross-realm plain request & details accepted
  const crossReq = vm.runInNewContext(
    '({ operation: "sync", actor: "cross-admin", details: { id: "r1" } })'
  );
  assert.equal(
    executeKnowledgeAuthorizedOperationV5(boundary, crossReq, () => 'synced'),
    'synced'
  );
});

test('executeKnowledgeAuthorizedOperationV5 rejects blank actor, invalid stateRoot/planRoot, and snapshots getters once', () => {
  const { boundary, audited } = makeBoundary();

  for (const badActor of ['', '   ', '\t\n', 42]) {
    assert.throws(
      () =>
        executeKnowledgeAuthorizedOperationV5(
          boundary,
          { operation: 'commit', actor: badActor },
          () => 'ok'
        ),
      /actor is required/i
    );
  }

  for (const badRoot of ['', '   ', 123, null, {}]) {
    assert.throws(
      () =>
        executeKnowledgeAuthorizedOperationV5(
          boundary,
          { operation: 'commit', actor: 'admin', stateRoot: badRoot },
          () => 'ok'
        ),
      /stateRoot/i
    );
    assert.throws(
      () =>
        executeKnowledgeAuthorizedOperationV5(
          boundary,
          { operation: 'commit', actor: 'admin', planRoot: badRoot },
          () => 'ok'
        ),
      /planRoot/i
    );
  }

  // Single-read snapshot protects against getter TOCTOU between authorize and audit
  let actorReads = 0;
  const toctouReq = {
    operation: 'policy',
    get actor() {
      actorReads += 1;
      return actorReads === 1 ? 'alice' : 'mallory';
    },
  };
  const out = executeKnowledgeAuthorizedOperationV5(boundary, toctouReq, () => 'done');
  assert.equal(out, 'done');
  assert.equal(actorReads, 1);
  assert.equal(audited.at(-1).actor, 'alice');
});
