import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import {
  createKnowledgeImageV5,
  executeKnowledgeAuthorizedOperationV5,
  KnowledgeImageStoreV5,
  KnowledgeSyncReplayCacheV1,
  planKnowledgeSyncMergeV5,
} from '../dist/index.js';

const DIGEST = `sha256-${'a'.repeat(64)}`;
const chunk = (text) => ({
  kind: 'chunk',
  bytes: new TextEncoder().encode(text),
  meta: {},
});

/** Fails after the caller has gone on, like a write to a full disk. */
const failLater = async () => {
  await null;
  throw new Error('disk full');
};

test('a V5 store does not take an image whose persist is still running', () => {
  const base = createKnowledgeImageV5({ objects: [chunk('a')] });
  const refused = {
    message:
      'V5 store persist returned a Promise. It must save the image before it returns; the store keeps its old image.',
  };

  const store = new KnowledgeImageStoreV5(base);
  const transaction = store.beginTransaction().addObject(chunk('b'));
  assert.throws(() => transaction.commitWith(failLater), refused);
  assert.equal(store.stateRoot, base.stateRoot);

  // The transaction is still open, as after every persist that throws.
  const saved = [];
  transaction.commitWith((image) => saved.push(image.stateRoot));
  assert.deepEqual(saved, [store.stateRoot]);
  assert.notEqual(store.stateRoot, base.stateRoot);

  const behind = new KnowledgeImageStoreV5(base);
  const remote = store.snapshot();
  assert.throws(
    () => behind.fastForward(remote, undefined, undefined, failLater),
    refused
  );
  assert.equal(behind.stateRoot, base.stateRoot);
  behind.fastForward(remote, undefined, undefined, () => {});
  assert.equal(behind.stateRoot, store.stateRoot);

  const other = createKnowledgeImageV5({
    baseImage: base,
    objects: [chunk('c')],
  });
  const plan = planKnowledgeSyncMergeV5(remote, other, base);
  const merge = (persist) =>
    behind.merge(
      other,
      base,
      {
        plan,
        resolution: {
          decisions: plan.conflicts.map(({ kind, key }) => ({
            kind,
            key,
            choice: 'local',
          })),
        },
        authorize: () => true,
      },
      undefined,
      undefined,
      undefined,
      persist
    );
  assert.throws(() => merge(failLater), refused);
  assert.equal(behind.stateRoot, remote.stateRoot);
  assert.notEqual(merge(() => {}).stateRoot, remote.stateRoot);
});

test('a V5 replay cache does not take an entry whose onChange is still running', () => {
  let onChange = failLater;
  const cache = new KnowledgeSyncReplayCacheV1({
    onChange: (state) => onChange(state),
  });
  const accept = () =>
    cache.acceptVerifiedRequest({ requestId: DIGEST, expiresAt: 300 }, 100);
  assert.throws(accept, {
    message:
      'V5 sync replay cache onChange returned a Promise. It must save the entries before it returns; the cache keeps its old entries.',
  });
  assert.equal(cache.size, 0);
  onChange = () => {};
  accept();
  assert.equal(cache.size, 1);
});

test('a V5 authorized operation does not run while its audit is still running', () => {
  const request = { operation: 'commit', actor: 'editor' };
  const run = (authorize, audit) => {
    let ran = 0;
    let message;
    try {
      executeKnowledgeAuthorizedOperationV5(
        { authorize, audit },
        request,
        () => (ran += 1)
      );
    } catch (error) {
      message = error.message;
    }
    return { ran, message };
  };
  const events = [];
  const record = (event) => events.push(event.allowed);

  const refused = {
    ran: 0,
    message:
      'V5 authorized operation audit returned a Promise. It must record the event before it returns; the operation did not run.',
  };
  assert.deepEqual(
    run(() => true, failLater),
    refused
  );
  // The query of a database client: it would start with the call of `then`.
  let started = 0;
  const lazyQuery = { then: () => (started += 1) };
  assert.deepEqual(
    run(
      () => true,
      () => lazyQuery
    ),
    refused
  );
  assert.equal(started, 0);
  // postgres.js: the query class extends Promise, and catch starts it too.
  class Query extends Promise {
    then(...args) {
      started += 1;
      return super.then(...args);
    }
    catch(...args) {
      started += 1;
      return super.catch(...args);
    }
  }
  assert.deepEqual(
    run(
      () => true,
      () => new Query(() => {})
    ),
    refused
  );
  assert.equal(started, 0);

  // A rejection that nobody ignores would fail this test file.
  assert.deepEqual(run(failLater, failLater), refused);
  assert.deepEqual(
    run(failLater, () => {
      throw new Error('audit file');
    }),
    { ran: 0, message: 'audit file' }
  );
  assert.deepEqual(
    run(
      () => true,
      () => runInNewContext('Promise.reject(new Error("disk full"))')
    ),
    refused
  );
  const foreign = new Proxy(Promise.resolve(), {
    getPrototypeOf() {
      throw new RangeError('foreign trap');
    },
  });
  assert.deepEqual(
    run(
      () => true,
      () => foreign
    ),
    refused
  );

  assert.deepEqual(
    run(async () => true, record),
    {
      ran: 0,
      message:
        'V5 commit operation authorization denied. authorize returned a Promise; it must return true or false.',
    }
  );
  assert.deepEqual(
    run(() => false, record),
    { ran: 0, message: 'V5 commit operation authorization denied.' }
  );
  assert.deepEqual(
    run(() => true, record),
    { ran: 1, message: undefined }
  );
  assert.deepEqual(events, [false, false, true]);
});
