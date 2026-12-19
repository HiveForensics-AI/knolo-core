import assert from 'node:assert/strict';
import test from 'node:test';
import { consolidateMemories } from '../dist/index.js';

function makeMemory(overrides = {}) {
  return {
    id: 'm1',
    kind: 'note',
    text: 'hello',
    labels: ['alpha'],
    namespace: 'project.alpha',
    importance: 0.5,
    confidence: 0.5,
    ts: 1000,
    ...overrides,
  };
}

test('consolidateMemories rejects revoked Proxies and built-in non-records cleanly', () => {
  const { proxy: revokedObj, revoke: revokeObj } = Proxy.revocable({}, {});
  revokeObj();
  const { proxy: revokedArr, revoke: revokeArr } = Proxy.revocable([], {});
  revokeArr();

  const valid = [makeMemory()];
  assert.throws(() => consolidateMemories(revokedObj), /memories/i);
  assert.throws(() => consolidateMemories(revokedArr), /memories/i);
  assert.throws(() => consolidateMemories(valid, revokedObj), /options/i);
  assert.throws(() => consolidateMemories(valid, new Date()), /options/i);
  assert.throws(() => consolidateMemories(valid, new Map()), /options/i);
  assert.throws(
    () => consolidateMemories(valid, { kind: revokedArr }),
    /kind/i
  );
  assert.throws(
    () => consolidateMemories(valid, { namespace: revokedArr }),
    /namespace/i
  );
  assert.throws(() => consolidateMemories([revokedObj]), /memory/i);
});

test('consolidateMemories sorts deterministically by UTF-16 code units and handles extreme finite timestamps without overflow', () => {
  const memories = [
    makeMemory({ id: 'b', ts: 100 }),
    makeMemory({ id: 'A', ts: 100 }),
    makeMemory({ id: 'a', ts: 100 }),
    makeMemory({ id: 'B', ts: 100 }),
    makeMemory({ id: 'early', ts: -1e308 }),
    makeMemory({ id: 'late', ts: 1e308 }),
  ];
  const docs = consolidateMemories(memories, { now: 1e308 });
  assert.deepEqual(
    docs.map((d) => d.id),
    ['early', 'A', 'B', 'a', 'b', 'late']
  );

  // Age filtering with extreme finite timestamps (no NaN or overflow bugs)
  const filtered = consolidateMemories(
    [
      makeMemory({ id: 'very-old', ts: -1e308 }),
      makeMemory({ id: 'recent', ts: 1e308 }),
    ],
    { now: 1e308, maxAgeMs: 1000 }
  );
  assert.deepEqual(
    filtered.map((d) => d.id),
    ['recent']
  );
});

test('consolidateMemories rejects non-finite timestamps, sparse arrays, negative/huge Proxy lengths, and malformed entries', () => {
  assert.throws(
    () =>
      consolidateMemories([makeMemory({ ts: NaN })], {
        now: 1000,
        minAgeMs: 0,
        maxAgeMs: 500,
      }),
    /ts/i
  );
  assert.throws(
    () => consolidateMemories([makeMemory({ ts: Infinity })], { now: 1000 }),
    /ts/i
  );

  // eslint-disable-next-line no-sparse-arrays
  const sparse = [, makeMemory()];
  assert.throws(() => consolidateMemories(sparse), /memory|sparse/i);

  // eslint-disable-next-line no-sparse-arrays
  const sparseLabels = [, 'alpha'];
  assert.throws(
    () => consolidateMemories([makeMemory({ labels: sparseLabels })]),
    /labels/i
  );
  assert.throws(() => consolidateMemories([makeMemory({ id: 123 })]), /id/i);
  assert.throws(
    () => consolidateMemories([makeMemory({ kind: null })]),
    /kind/i
  );
  assert.throws(
    () => consolidateMemories([makeMemory({ text: undefined })]),
    /text/i
  );
  assert.throws(() => consolidateMemories([null]), /memory/i);

  const negLenProxy = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -1;
      return Reflect.get(target, prop, receiver);
    },
  });
  const hugeLenProxy = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return 1_000_000_000;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(() => consolidateMemories(negLenProxy), /memories/i);
  assert.throws(() => consolidateMemories(hugeLenProxy), /memories/i);
  assert.throws(
    () => consolidateMemories([makeMemory()], { kind: hugeLenProxy }),
    /kind/i
  );
});

test('consolidateMemories reads option and memory getters in a single pass (no TOCTOU)', () => {
  let nowReads = 0;
  let tsReads = 0;
  const mem = {
    id: 'm1',
    kind: 'note',
    text: 'hello',
    labels: ['alpha'],
    namespace: 'project.alpha',
    importance: 0.8,
    confidence: 0.8,
    get ts() {
      tsReads += 1;
      return tsReads === 1 ? 500 : 999_999;
    },
  };
  const opts = {
    get now() {
      nowReads += 1;
      return 1000;
    },
    minAgeMs: 100,
    maxAgeMs: 1000,
  };
  const docs = consolidateMemories([mem], opts);
  assert.equal(docs.length, 1);
  assert.equal(nowReads, 1);
  assert.equal(tsReads, 1);
});

test('consolidateMemories invokes cortex.now bound to cortex for plain objects and class instances, and skips it when opts.now is provided', () => {
  const plainCortex = {
    memories: [makeMemory({ id: 'plain-1', ts: 500 })],
    baseNow: 1000,
    now() {
      return this.baseNow;
    },
  };
  const plainDocs = consolidateMemories(plainCortex, {
    minAgeMs: 400,
    maxAgeMs: 600,
  });
  assert.equal(plainDocs.length, 1);
  assert.equal(plainDocs[0].id, 'plain-1');

  class CustomCortex {
    constructor(memories, baseNow) {
      this.memories = memories;
      this.baseNow = baseNow;
    }
    now() {
      return this.baseNow;
    }
  }
  const instanceCortex = new CustomCortex(
    [makeMemory({ id: 'class-1', ts: 200 })],
    700
  );
  const classDocs = consolidateMemories(instanceCortex, {
    minAgeMs: 400,
    maxAgeMs: 600,
  });
  assert.equal(classDocs.length, 1);
  assert.equal(classDocs[0].id, 'class-1');

  let getterAccessed = false;
  const throwingNowCortex = {
    memories: [makeMemory({ id: 'override-1', ts: 900 })],
    get now() {
      getterAccessed = true;
      throw new Error('cortex.now must not be read when opts.now is supplied');
    },
  };
  const overrideDocs = consolidateMemories(throwingNowCortex, {
    now: 1000,
    maxAgeMs: 200,
  });
  assert.equal(overrideDocs.length, 1);
  assert.equal(overrideDocs[0].id, 'override-1');
  assert.equal(getterAccessed, false);
});

test('consolidateMemories rejects hostile opts.labels (revoked Proxy, giant length, sparse array)', () => {
  const valid = [makeMemory()];
  const { proxy: revokedLabels, revoke: revokeLabels } = Proxy.revocable(
    ['alpha'],
    {}
  );
  revokeLabels();

  const hugeLabelsProxy = new Proxy(['alpha'], {
    get(target, prop, receiver) {
      if (prop === 'length') return 1_000_000_000;
      return Reflect.get(target, prop, receiver);
    },
  });

  const sparseLabels = ['alpha'];
  sparseLabels.length = 3;

  assert.throws(
    () => consolidateMemories(valid, { labels: revokedLabels }),
    /labels/i
  );
  assert.throws(
    () => consolidateMemories(valid, { labels: hugeLabelsProxy }),
    /labels/i
  );
  assert.throws(
    () => consolidateMemories(valid, { labels: sparseLabels }),
    /labels/i
  );
});
