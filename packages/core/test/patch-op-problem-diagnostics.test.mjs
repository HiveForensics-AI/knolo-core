import assert from 'node:assert/strict';
import test from 'node:test';
import { createPatchPack } from '../dist/index.js';
import { withPatchOpReason } from '../dist/patch_op_problem.js';

const base = { blocks: ['alpha'], docIds: ['a'], meta: { version: 4 } };

const throwInvalidOp = () => {
  throw new Error('Invalid patch operation.');
};

const throwDocMismatch = () => {
  throw new Error(
    'Invalid patch upsert: doc.id must match id and doc.text must be non-empty.'
  );
};

test('W6-BUG-06: reads doc.id and op.id at most once (no getter TOCTOU)', () => {
  let docIdReads = 0;
  let opIdReads = 0;
  const doc = { text: 'alpha' };
  Object.defineProperty(doc, 'id', {
    enumerable: true,
    get() {
      docIdReads += 1;
      return docIdReads === 1 ? 'wrong' : undefined;
    },
  });
  const op = {
    op: 'upsert',
    ts: 1,
    actor: 'editor',
    doc,
  };
  Object.defineProperty(op, 'id', {
    enumerable: true,
    get() {
      opIdReads += 1;
      return opIdReads === 1 ? 'a' : 'other';
    },
  });

  assert.throws(() => withPatchOpReason(op, 'ops[0]', throwDocMismatch), {
    message:
      'Invalid patch upsert: doc.id must match id and doc.text must be non-empty. ops[0].doc.id is not the same as the id of the operation.',
  });
  assert.equal(docIdReads, 1, 'doc.id must be read exactly once');
  assert.equal(opIdReads, 1, 'op.id must be read exactly once');

  // If op.id flips on second read while doc.id matches first read, must not false-mismatch.
  let opIdReads2 = 0;
  const op2 = {
    op: 'upsert',
    ts: 1,
    actor: 'editor',
    doc: { id: 'a', text: '   ' },
  };
  Object.defineProperty(op2, 'id', {
    enumerable: true,
    get() {
      opIdReads2 += 1;
      return opIdReads2 === 1 ? 'a' : 'flipped';
    },
  });
  assert.throws(() => withPatchOpReason(op2, 'ops[0]', throwDocMismatch), {
    message:
      'Invalid patch upsert: doc.id must match id and doc.text must be non-empty. ops[0].doc.text must be a string that is not blank.',
  });
  assert.equal(opIdReads2, 1, 'op.id must be read once before doc.text check');
});

test('W6-BUG-06: accepts Object.create(null) for op and doc consistently with patch_pack', () => {
  const nullRemove = Object.assign(Object.create(null), {
    op: 'remove',
    id: 'd1',
    ts: 1,
    actor: 'a',
  });
  // Must not be misdiagnosed as "ops[0] must be a plain object."
  assert.throws(() => withPatchOpReason(nullRemove, 'ops[0]', throwInvalidOp), {
    message: 'Invalid patch operation.',
  });

  // End-to-end: null-prototype remove op succeeds in createPatchPack.
  const pack = createPatchPack(base, [nullRemove]);
  assert.equal(pack.ops.length, 1);

  // Null-prototype op with bad own field reports the exact field diagnostic.
  const nullBadActor = Object.assign(Object.create(null), {
    op: 'remove',
    id: 'd1',
    ts: 1,
    actor: '   ',
  });
  assert.throws(() => createPatchPack(base, [nullBadActor]), {
    message:
      'Invalid patch operation: ts must be finite and actor must be non-empty. ops[0].actor must be a string that is not blank.',
  });

  // Null-prototype doc with mismatched id reports doc.id mismatch, not plain-object error.
  const nullDoc = Object.assign(Object.create(null), {
    id: 'wrong',
    text: 'alpha',
  });
  const nullUpsert = Object.assign(Object.create(null), {
    op: 'upsert',
    id: 'a',
    ts: 1,
    actor: 'editor',
    doc: nullDoc,
  });
  assert.throws(() => createPatchPack(base, [nullUpsert]), {
    message:
      'Invalid patch upsert: doc.id must match id and doc.text must be non-empty. ops[0].doc.id is not the same as the id of the operation.',
  });
});

test('W6-BUG-06: rejects exotic built-ins, prototype-stripped exotics, and revoked Proxies on op and doc', () => {
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();

  const strippedDate = Object.setPrototypeOf(new Date(), Object.prototype);
  const strippedError = Object.setPrototypeOf(new Error('err'), null);
  const strippedMap = Object.setPrototypeOf(new Map(), Object.prototype);
  const strippedWeakRef = Object.setPrototypeOf(new WeakRef({}), null);
  const strippedPromise = Object.setPrototypeOf(Promise.resolve(1), null);
  const taggedNull = Object.create(null);
  taggedNull[Symbol.toStringTag] = 'Object';
  class CustomDoc {
    id = 'a';
    text = 'alpha';
  }

  for (const badOp of [
    revoked,
    new Date(),
    new Map(),
    new Error('err'),
    strippedDate,
    strippedError,
    strippedMap,
    strippedWeakRef,
    strippedPromise,
    taggedNull,
    new CustomDoc(),
  ]) {
    assert.throws(() => withPatchOpReason(badOp, 'ops[0]', throwInvalidOp), {
      message: 'Invalid patch operation. ops[0] must be a plain object.',
    });
  }

  for (const badDoc of [
    revoked,
    new Date(),
    new Map(),
    new Error('err'),
    strippedDate,
    strippedError,
    strippedMap,
    strippedWeakRef,
    strippedPromise,
    taggedNull,
    new CustomDoc(),
  ]) {
    const op = { op: 'upsert', id: 'a', ts: 1, actor: 'editor', doc: badDoc };
    assert.throws(() => withPatchOpReason(op, 'ops[0]', throwDocMismatch), {
      message:
        'Invalid patch upsert: doc.id must match id and doc.text must be non-empty. ops[0].doc must be a plain object with id and text.',
    });
  }

  // Throwing getter on doc.id keeps original error cleanly.
  const throwingDoc = { text: 'alpha' };
  Object.defineProperty(throwingDoc, 'id', {
    enumerable: true,
    get() {
      throw new Error('unreadable');
    },
  });
  const opWithThrowingDoc = {
    op: 'upsert',
    id: 'a',
    ts: 1,
    actor: 'editor',
    doc: throwingDoc,
  };
  assert.throws(
    () => withPatchOpReason(opWithThrowingDoc, 'ops[0]', throwDocMismatch),
    {
      message:
        'Invalid patch upsert: doc.id must match id and doc.text must be non-empty.',
    }
  );
});
