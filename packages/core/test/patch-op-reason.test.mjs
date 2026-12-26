import assert from 'node:assert/strict';
import test from 'node:test';
import {
  appendPatch,
  createPatchPack,
  deserializePatchPack,
  serializePatchPack,
} from '../dist/index.js';

const base = { blocks: ['alpha'], docIds: ['a'], meta: { version: 4 } };
const upsert = (change) => ({
  op: 'upsert',
  id: 'a',
  doc: { id: 'a', text: 'alpha' },
  ts: 1,
  actor: 'editor',
  ...change,
});
const remove = { op: 'remove', id: 'b', ts: 1, actor: 'editor' };

const FIELDS =
  'Invalid patch operation: ts must be finite and actor must be non-empty.';
const KIND = 'Invalid patch operation: expected upsert or remove.';
const DOC =
  'Invalid patch upsert: doc.id must match id and doc.text must be non-empty.';
const cases = [
  ['remove b', 'Invalid patch operation. # must be a plain object.'],
  [
    upsert({ id: ' ' }),
    'Patch operation id must be a non-empty string. #.id must be a string that is not blank.',
  ],
  [
    upsert({ ts: '2026-01-01T00:00:00Z' }),
    `${FIELDS} #.ts must be a finite number, such as Date.now().`,
  ],
  [
    upsert({ actor: '' }),
    `${FIELDS} #.actor must be a string that is not blank.`,
  ],
  [upsert({ op: 'update' }), `${KIND} #.op must be "upsert" or "remove".`],
  [
    upsert({ doc: undefined }),
    `${KIND} #.doc must be a plain object with id and text.`,
  ],
  [upsert({ doc: { text: 'alpha' } }), `${DOC} #.doc.id is missing.`],
  [
    upsert({ doc: { id: 'b', text: 'alpha' } }),
    `${DOC} #.doc.id is not the same as the id of the operation.`,
  ],
  [
    upsert({ doc: { id: 'a', text: ' ' } }),
    `${DOC} #.doc.text must be a string that is not blank.`,
  ],
  [
    upsert({ doc: { id: 'a', text: 'alpha', heading: null } }),
    'Invalid patch upsert heading. #.doc.heading must be a string when it is there.',
  ],
  [
    upsert({ doc: { id: 'a', text: 'alpha', namespace: ['x'] } }),
    'Invalid patch upsert namespace. #.doc.namespace must be a string when it is there.',
  ],
];

test('a refused patch operation is named with its field', () => {
  const pack = createPatchPack(base, [remove]);
  for (const [op, text] of cases) {
    const inPack = { message: text.replaceAll('#', 'ops[1]') };
    assert.throws(() => createPatchPack(base, [remove, op]), inPack);
    const json = JSON.stringify({ ...pack, ops: [remove, op] });
    assert.throws(
      () => deserializePatchPack(new TextEncoder().encode(json)),
      inPack
    );
    assert.throws(() => appendPatch(pack, op), {
      message: text.replaceAll('#', 'op'),
    });
  }
});

test('an operation or document of another type is not called wrong in its fields', () => {
  const inMap = (fields) => Object.assign(new Map(), fields);
  assert.throws(() => createPatchPack(base, [inMap(upsert({}))]), {
    message: 'Invalid patch operation. ops[0] must be a plain object.',
  });
  class Model {
    get id() {
      return 'a';
    }
  }
  for (const op of [new Map(Object.entries(upsert({}))), new Model()]) {
    assert.throws(() => createPatchPack(base, [op]), {
      message: 'Invalid patch operation. ops[0] must be a plain object.',
    });
  }
  const doc = inMap({ id: 'a', text: 'alpha' });
  assert.throws(() => createPatchPack(base, [upsert({ doc })]), {
    message: `${KIND} ops[0].doc must be a plain object with id and text.`,
  });
});

test('an operation that cannot be read again keeps its first error', () => {
  let reads = 0;
  const op = upsert({});
  Object.defineProperty(op, 'ts', {
    enumerable: true,
    get() {
      reads += 1;
      if (reads > 1) throw new Error('read twice');
      return undefined;
    },
  });
  assert.throws(() => createPatchPack(base, [op]), { message: FIELDS });
});

test('good patch operations keep their order and bytes', () => {
  const pack = createPatchPack(base, [upsert({ ts: 2 }), remove]);
  assert.deepEqual(
    pack.ops.map(({ op }) => op),
    ['remove', 'upsert']
  );
  assert.deepEqual(deserializePatchPack(serializePatchPack(pack)), pack);
  assert.equal(appendPatch(pack, upsert({ id: 'a', ts: 3 })).ops.length, 3);
});
