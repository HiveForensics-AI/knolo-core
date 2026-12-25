import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { recall } from '../dist/index.js';

function makeMemory(overrides = {}) {
  return {
    version: 1,
    id: 'mem_1',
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
    ...overrides,
  };
}

function makeReboundBuiltin(instance, proto = Object.prototype) {
  Object.setPrototypeOf(instance, proto);
  return instance;
}

function makeNonPlainObjects() {
  const withTag = { [Symbol.toStringTag]: 'Map' };
  const withObjectTag = { [Symbol.toStringTag]: 'Object' };
  const nullProtoWithTag = Object.create(null);
  Object.defineProperty(nullProtoWithTag, Symbol.toStringTag, {
    value: 'Object',
    enumerable: false,
  });

  const reboundError = makeReboundBuiltin(new Error('boom'));
  const realError = new Error('boom');
  Object.setPrototypeOf(realError, null);
  Object.defineProperty(realError, Symbol.toStringTag, { value: 'Object' });

  const hostileProxy = new Proxy(
    {},
    {
      getPrototypeOf() {
        throw new Error('trap boom');
      },
    }
  );

  return [
    ['own Symbol.toStringTag (Map)', withTag],
    ['own Symbol.toStringTag (Object)', withObjectTag],
    ['null-proto own Symbol.toStringTag', nullProtoWithTag],
    ['Error instance', new Error('boom')],
    ['prototype-rebound Error', reboundError],
    ['null-proto tagged Error', realError],
    ['prototype-rebound Date', makeReboundBuiltin(new Date(0))],
    ['prototype-rebound RegExp', makeReboundBuiltin(/alpha/)],
    ['prototype-rebound Map', makeReboundBuiltin(new Map())],
    ['prototype-rebound Set', makeReboundBuiltin(new Set())],
    ['prototype-rebound WeakMap', makeReboundBuiltin(new WeakMap())],
    ['prototype-rebound WeakSet', makeReboundBuiltin(new WeakSet())],
    ['prototype-rebound ArrayBuffer', makeReboundBuiltin(new ArrayBuffer(8))],
    ['prototype-rebound boxed String', makeReboundBuiltin(new String('x'))],
    ['prototype-rebound boxed Number', makeReboundBuiltin(new Number(1))],
    ['prototype-rebound boxed Boolean', makeReboundBuiltin(new Boolean(true))],
    ['Uint8Array view', new Uint8Array(4)],
    ['DataView', new DataView(new ArrayBuffer(4))],
    ['throwing Proxy', hostileProxy],
  ];
}

test('recall rejects own Symbol.toStringTag, rebound built-ins, views, and hostile proxies as options or cortex', () => {
  const memories = [makeMemory()];

  for (const [label, bad] of makeNonPlainObjects()) {
    assert.throws(
      () => recall(memories, 'alpha', bad),
      TypeError,
      `opts should reject ${label}`
    );

    if (!Object.isFrozen(bad) && label !== 'throwing Proxy') {
      try {
        Object.defineProperty(bad, 'memories', {
          value: memories,
          configurable: true,
        });
      } catch {
        // non-extensible or unsupported target
      }
    }
    assert.throws(
      () => recall(bad, 'alpha'),
      TypeError,
      `cortex should reject ${label}`
    );
  }

  const nullProtoOpts = Object.create(null);
  nullProtoOpts.minImportance = 0.5;
  const nullProtoCortex = Object.create(null);
  nullProtoCortex.memories = memories;
  const hits = recall(nullProtoCortex, 'alpha', nullProtoOpts);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].id, 'mem_1');
});

test('recall plain-object guard works on Node 20/22 without Error.isError or structuredClone', () => {
  const moduleUrl = new URL('../dist/index.js', import.meta.url).href;
  const script = `
    import assert from 'node:assert/strict';
    let cloneCalls = 0;
    Object.defineProperty(Error, 'isError', {
      value: undefined,
      configurable: true,
      writable: true,
    });
    globalThis.structuredClone = () => {
      cloneCalls += 1;
      throw new Error('structuredClone must not be called');
    };
    const { recall } = await import(${JSON.stringify(moduleUrl)});
    const mems = [{
      version: 1,
      id: 'm1',
      kind: 'note',
      text: 'alpha',
      labels: [],
      ts: 10,
      actor: 'alice',
      links: [],
    }];
    const reboundError = Object.setPrototypeOf(new Error('x'), Object.prototype);
    const taggedError = Object.setPrototypeOf(new Error('x'), null);
    Object.defineProperty(taggedError, Symbol.toStringTag, { value: 'Object' });
    const taggedObj = { [Symbol.toStringTag]: 'Object' };
    const reboundMap = Object.setPrototypeOf(new Map(), Object.prototype);
    for (const bad of [new Error('x'), reboundError, taggedError, taggedObj, reboundMap]) {
      assert.throws(() => recall(mems, 'alpha', bad), TypeError);
    }
    const nullOpts = Object.create(null);
    nullOpts.topK = 1;
    assert.equal(recall(mems, 'alpha', nullOpts).length, 1);
    assert.equal(cloneCalls, 0);
  `;
  execFileSync(process.execPath, ['--input-type=module', '-e', script], {
    stdio: 'pipe',
  });
});

test('recall snapshots cortex.memories exactly once (getter TOCTOU guard)', () => {
  let reads = 0;
  const good = makeMemory({ id: 'mem_good', text: 'alpha' });
  const evil = makeMemory({ id: 'mem_evil', text: 'alpha' });
  const cortex = {};
  Object.defineProperty(cortex, 'memories', {
    enumerable: true,
    get() {
      reads += 1;
      return reads === 1 ? [good] : [evil];
    },
  });

  const hits = recall(cortex, 'alpha');
  assert.equal(reads, 1);
  assert.deepEqual(
    hits.map((hit) => hit.id),
    ['mem_good']
  );

  let swapReads = 0;
  const swapCortex = {};
  Object.defineProperty(swapCortex, 'memories', {
    enumerable: true,
    get() {
      swapReads += 1;
      return swapReads === 1 ? [good] : 'not-an-array';
    },
  });

  const swapHits = recall(swapCortex, 'alpha');
  assert.equal(swapReads, 1);
  assert.deepEqual(
    swapHits.map((hit) => hit.id),
    ['mem_good']
  );
});

test('recall snapshots string filter array entries exactly once (getter TOCTOU guard)', () => {
  const memories = [
    makeMemory({
      id: 'mem_note',
      kind: 'note',
      namespace: 'team.alpha',
      source: 'runbook',
    }),
    makeMemory({
      id: 'mem_other',
      kind: 'secret',
      namespace: 'team.secret',
      source: 'secret',
    }),
  ];

  for (const [field, first, second, expectedId] of [
    ['kind', 'note', 42, 'mem_note'],
    ['namespace', 'team.alpha', 'team.secret', 'mem_note'],
    ['source', 'runbook', 99, 'mem_note'],
  ]) {
    let reads = 0;
    const filter = [];
    Object.defineProperty(filter, 0, {
      enumerable: true,
      get() {
        reads += 1;
        return reads === 1 ? first : second;
      },
    });
    const hits = recall(memories, '', { [field]: filter });
    assert.equal(reads, 1, `${field} element getter must be read once`);
    assert.deepEqual(
      hits.map((hit) => hit.id),
      [expectedId]
    );
  }
});

test('recall snapshots memory getters once and skips sparse holes', () => {
  const counts = {
    kind: 0,
    labels: 0,
    namespace: 0,
    source: 0,
    ts: 0,
    importance: 0,
    confidence: 0,
  };
  const mem = {
    version: 1,
    id: 'mem_getter',
    text: 'alpha checklist',
    actor: 'alice',
    links: [],
  };
  const values = {
    kind: ['note', 'other'],
    labels: [['ops'], ['other']],
    namespace: ['team.alpha', 'other'],
    source: ['runbook', 'other'],
    ts: [100, 1],
    importance: [0.9, 0.1],
    confidence: [0.9, 0.1],
  };
  for (const [key, [first, second]] of Object.entries(values)) {
    Object.defineProperty(mem, key, {
      enumerable: true,
      get() {
        counts[key] += 1;
        return counts[key] === 1 ? first : second;
      },
    });
  }

  const sparse = [];
  sparse[1] = mem;
  const hits = recall(sparse, 'alpha', {
    kind: 'note',
    labels: 'ops',
    namespace: 'team.alpha',
    source: 'runbook',
    since: 50,
    until: 150,
    minImportance: 0.5,
    minConfidence: 0.5,
  });

  assert.equal(hits.length, 1);
  assert.equal(hits[0].id, 'mem_getter');
  assert.equal(hits[0].kindScore, 1);
  assert.equal(hits[0].labelScore, 1);
  assert.equal(hits[0].namespaceScore, 1);
  assert.equal(hits[0].sourceScore, 1);
  assert.deepEqual(counts, {
    kind: 1,
    labels: 1,
    namespace: 1,
    source: 1,
    ts: 1,
    importance: 1,
    confidence: 1,
  });
});

test('recall scores string and unnormalized memory labels consistently with label filters', () => {
  const stringLabelMem = makeMemory({
    id: 'mem_str',
    text: 'unrelated',
    labels: 'Ops Alpha',
  });
  const unnormalizedMem = makeMemory({
    id: 'mem_raw',
    text: 'unrelated',
    labels: ['Ops/Prod'],
  });

  const filterHits = recall([stringLabelMem, unnormalizedMem], '', {
    labels: 'ops',
  });
  assert.equal(filterHits.length, 2);
  for (const hit of filterHits) {
    assert.equal(hit.labelScore, 1, `expected labelScore=1 for ${hit.id}`);
  }

  const queryHits = recall([stringLabelMem], 'alpha');
  assert.equal(queryHits.length, 1);
  assert.equal(queryHits[0].id, 'mem_str');
  assert.equal(queryHits[0].labelScore, 1);
});

test('recall excludes NaN timestamps when since or until filters are set', () => {
  const badTs = makeMemory({ id: 'mem_nan', ts: Number.NaN });
  const goodTs = makeMemory({ id: 'mem_ok', ts: 0 });

  assert.deepEqual(
    recall([badTs, goodTs], 'alpha', { since: -0 }).map((hit) => hit.id),
    ['mem_ok']
  );
  assert.deepEqual(
    recall([badTs, goodTs], 'alpha', { until: 0 }).map((hit) => hit.id),
    ['mem_ok']
  );
});
