import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  consolidateMemories,
  createCortex,
  recall,
  remember,
} from '../dist/index.js';

test('recall ignores null/primitive/exotic memory entries and handles missing text/kind safely', () => {
  const valid = {
    version: 1,
    id: 'mem_ok',
    kind: 'note',
    text: 'Alpha deployment checklist',
    labels: ['ops'],
    namespace: 'team.alpha',
    source: 'runbook',
    importance: 0.8,
    confidence: 0.8,
    ts: 100,
    actor: 'alice',
    links: [],
  };
  const reparentedDate = Object.assign(new Date(), valid, { id: 'mem_date' });
  Object.setPrototypeOf(reparentedDate, Object.prototype);
  const partial = {
    version: 1,
    id: 'mem_partial',
    kind: undefined,
    text: undefined,
    labels: [],
    ts: 50,
    actor: 'alice',
    links: [],
  };

  const hits = recall([null, undefined, 42, 'bad', reparentedDate, partial, valid], 'alpha', {
    topK: 5,
  });
  assert.deepEqual(
    hits.map((h) => h.id),
    ['mem_ok']
  );
});

test('recall finds memories that are class instances or come from another realm', () => {
  const { cortex, memory } = remember(
    createCortex({ actor: 'alice', now: () => 100 }),
    {
      kind: 'note',
      text: 'Alpha deployment checklist',
      labels: ['ops'],
      namespace: 'team.alpha',
    }
  );
  class BaseEntity {
    touch() {}
  }
  class MemoryRow extends BaseEntity {
    constructor(row) {
      super();
      Object.assign(this, row);
    }
  }
  const expected = recall(cortex, 'alpha');
  assert.equal(expected.length, 1);
  assert.equal(expected[0].id, memory.id);

  const sources = {
    'class instance': [new MemoryRow(memory)],
    'object from another realm': [
      vm.runInNewContext('JSON.parse(raw)', { raw: JSON.stringify(memory) }),
    ],
    'array from another realm': vm.runInNewContext('JSON.parse(raw)', {
      raw: JSON.stringify([memory]),
    }),
  };
  for (const [name, memories] of Object.entries(sources)) {
    // The same records already become pack documents.
    assert.equal(consolidateMemories(memories).length, 1, name);
    assert.deepEqual(
      JSON.parse(JSON.stringify(recall(memories, 'alpha'))),
      JSON.parse(JSON.stringify(expected)),
      name
    );
    assert.equal(recall(memories, '', { labels: 'ops' }).length, 1, name);
    assert.equal(recall({ memories }, 'alpha').length, 1, name);
  }

  // Built-in values are still not memories, whatever fields they carry.
  class ErrorRow extends Error {}
  class MapRow extends Map {}
  const builtins = [
    Object.assign(new ErrorRow('alpha'), memory),
    Object.assign(new MapRow(), memory),
    Object.assign(Promise.resolve(), memory),
    Object.assign([], memory),
    Object.assign(vm.runInNewContext('new Date(0)'), memory),
  ];
  // The same values without a prototype, or behind the one of a class.
  class TaggedRow {
    get [Symbol.toStringTag]() {
      return 'Object';
    }
  }
  for (const prototype of [null, Object.prototype, MemoryRow.prototype])
    for (const value of [
      Promise.resolve(),
      new WeakRef({}),
      new FinalizationRegistry(() => {}),
      new Map(),
      new Date(0),
    ])
      builtins.push(
        Object.setPrototypeOf(Object.assign(value, memory), prototype)
      );
  builtins.push(
    Object.setPrototypeOf(
      Object.assign(new Error('alpha'), memory),
      TaggedRow.prototype
    )
  );
  const { proxy, revoke } = Proxy.revocable({ ...memory }, {});
  revoke();
  builtins.push(proxy);
  assert.deepEqual(recall(builtins, 'alpha'), []);
});
