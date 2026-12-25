import assert from 'node:assert/strict';
import test from 'node:test';
import {
  KnowledgeImageStoreV5,
  createKnowledgeImageV5,
} from '../dist/index.js';

const bytes = new TextEncoder().encode('text');
const good = { kind: 'chunk', bytes, meta: { title: 'Good', page: 1 } };

function messageFor(object) {
  let message;
  assert.throws(
    () => createKnowledgeImageV5({ objects: [good, object] }),
    (error) => {
      message = error.message;
      return true;
    }
  );
  return message;
}

test('a value that a V5 image cannot store is named with its object and field', () => {
  const integers = 'V5 CBOR numbers must be safe integers.';
  const unsupported = 'Unsupported V5 CBOR value.';
  const circular = { list: [1] };
  circular.list.push(circular);
  const sparse = [];
  sparse[4_000_000_000] = true;
  class Score {}
  const cases = [
    [{ score: 0.5 }, '.score (0.5)', integers],
    [{ score: NaN }, '.score (NaN)', integers],
    [{ offset: -0 }, '.offset (-0)', integers],
    [{ pages: [1, { from: 1.5 }] }, '.pages[1].from (1.5)', integers],
    [{ 'x-score': 0.5 }, '["x-score"] (0.5)', integers],
    [{ title: undefined }, '.title (undefined)', unsupported],
    [{ at: new Date(0) }, '.at (Date)', unsupported],
    [{ score: new Score() }, '.score (Score)', unsupported],
    [
      { title: 'a\ud800' },
      '.title (string)',
      'V5 CBOR strings must not contain lone surrogates.',
    ],
    [circular, '.list[1] (Object)', 'Circular reference in V5 CBOR value.'],
    [
      { ids: sparse },
      '.ids (Array)',
      'Sparse arrays are not supported in V5 CBOR.',
    ],
    [undefined, ' (undefined)', unsupported],
  ];
  for (const [meta, place, reason] of cases)
    assert.equal(
      messageFor({ kind: 'chunk', bytes, meta }),
      `objects[1].meta${place} cannot be stored: ${reason}`
    );
  assert.equal(
    messageFor({ bytes, meta: {} }),
    `objects[1].kind (undefined) cannot be stored: ${unsupported}`
  );
});

test('a store transaction names the value too, and the store keeps its image', () => {
  const store = new KnowledgeImageStoreV5(
    createKnowledgeImageV5({ objects: [good] })
  );
  const before = store.snapshot().commitDigest;
  const tx = store.beginTransaction({ actor: 'importer' });
  tx.addObject({ kind: 'chunk', bytes, meta: { page: 2 } });
  tx.addObject({ kind: 'chunk', bytes, meta: { score: 0.25 } });
  assert.throws(() => tx.commit(), {
    message:
      'objects[1].meta.score (0.25) cannot be stored: V5 CBOR numbers must be safe integers.',
  });
  tx.rollback();
  assert.equal(store.snapshot().commitDigest, before);
});

test('an error from a metadata getter is passed on, whatever it is', () => {
  const unreadable = new Error('closed');
  Object.defineProperty(unreadable, 'message', {
    get() {
      throw new Error('no message');
    },
  });
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  for (const thrown of [
    new Error('database closed'),
    unreadable,
    revoked.proxy,
    'closed',
    null,
  ]) {
    const meta = {
      get title() {
        throw thrown;
      },
    };
    let caught = 'nothing';
    try {
      createKnowledgeImageV5({ objects: [{ kind: 'chunk', bytes, meta }] });
    } catch (error) {
      caught = error;
    }
    assert.ok(caught === thrown);
  }
});

test('a value that cannot be read a second time keeps the encoder error', () => {
  let reads = 0;
  const meta = {
    get score() {
      reads += 1;
      if (reads > 1) throw new Error('read twice');
      return 0.5;
    },
  };
  assert.equal(
    messageFor({ kind: 'chunk', bytes, meta }),
    'V5 CBOR numbers must be safe integers.'
  );
});

test('the list of objects is read once', () => {
  let reads = 0;
  const options = {
    get objects() {
      reads += 1;
      return [{ ...good }, { kind: 'chunk', bytes, meta: { score: 0.5 } }];
    },
  };
  assert.throws(() => createKnowledgeImageV5(options), {
    message: /^objects\[1\]\.meta\.score /,
  });
  assert.equal(reads, 1);
});
