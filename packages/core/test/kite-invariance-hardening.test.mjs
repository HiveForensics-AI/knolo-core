import assert from 'node:assert/strict';
import test from 'node:test';
import { KiteError, invarianceRoot } from '../dist/kite/index.js';
import { invarianceValue } from '../dist/kite/invariance.js';

function makeWorld(overrides = {}) {
  return {
    format: 'knolo-kite-world-1',
    question: 'Is payment approved?',
    asOf: '2026-01-15',
    stateRoot: 'sha256-' + 'a'.repeat(64),
    semanticRoot: null,
    obligations: [
      {
        id: 'ob-1',
        kind: 'evidence',
        met: true,
        hitIds: ['hit-1', 'hit-2'],
        sources: ['b.txt', 'a.txt'],
      },
      {
        id: 'ob-2',
        kind: 'authority',
        met: false,
        hitIds: [],
        sources: ['c.txt'],
      },
    ],
    rules: {
      format: 'knolo-kite-rules-1',
      proposition: 'payment approved',
      support: ['ob-1', 'ob-2'],
      oppose: ['ob-3', 'ob-4'],
      require: ['ob-1', 'ob-2'],
      conflicts: [
        { left: 'ob-1', right: 'ob-2' },
        { left: 'ob-2', right: 'ob-3' },
      ],
      completeness: [
        { id: 'c1', collection: 'approvals', obligationId: 'ob-2' },
        { id: 'c2', collection: 'invoices', obligationId: 'ob-1' },
      ],
    },
    completeness: {
      format: 'knolo-kite-completeness-1',
      declarations: [
        { id: 'c1', collection: 'approvals', signed: true },
        { id: 'c2', collection: 'invoices', signed: false },
      ],
    },
    changes: [
      { id: 'chg-1', kind: 'retract', obligationId: 'ob-1' },
      { id: 'chg-2', kind: 'amend', obligationId: 'ob-2' },
    ],
    bounds: {
      maxCounterfactualChanges: 2,
      maxGraphNodes: 5000,
      maxRetrievals: 64,
      maxVariants: 2048,
    },
    ...overrides,
  };
}

test('assertDenseArray snapshots elements once so getter deletion or swap cannot leak raw CBOR errors', () => {
  const world = makeWorld();
  const expected = invarianceRoot(world);

  // Getter on index 0 deletes index 1 when read; old code passed live array into .map(),
  // creating a sparse array that threw raw CBOR Error instead of KiteError.
  const deletingSupport = ['ob-1', 'ob-2'];
  let firstReads = 0;
  Object.defineProperty(deletingSupport, 0, {
    enumerable: true,
    configurable: true,
    get() {
      firstReads += 1;
      delete deletingSupport[1];
      return 'ob-1';
    },
  });
  assert.throws(
    () =>
      invarianceRoot({
        ...world,
        rules: { ...world.rules, support: deletingSupport },
      }),
    (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
  );
  assert.equal(firstReads, 1);

  // Getter switching element value on a second read must only be read once during snapshot.
  const flippingSupport = ['ob-1'];
  let secondReads = 0;
  Object.defineProperty(flippingSupport, 1, {
    enumerable: true,
    configurable: true,
    get() {
      secondReads += 1;
      return secondReads === 1 ? 'ob-2' : 'forged';
    },
  });
  assert.equal(
    invarianceRoot({
      ...world,
      rules: { ...world.rules, support: flippingSupport },
    }),
    expected
  );
  assert.equal(secondReads, 1);
});

test('invarianceRoot is invariant under permutations of set-valued rule and declaration lists', () => {
  const canonical = makeWorld();
  const permuted = makeWorld({
    obligations: [...canonical.obligations].reverse(),
    rules: {
      ...canonical.rules,
      support: [...canonical.rules.support].reverse(),
      oppose: [...canonical.rules.oppose].reverse(),
      require: [...canonical.rules.require].reverse(),
      conflicts: [...canonical.rules.conflicts].reverse(),
      completeness: [...canonical.rules.completeness].reverse(),
    },
    completeness: {
      ...canonical.completeness,
      declarations: [...canonical.completeness.declarations].reverse(),
    },
  });

  assert.deepEqual(invarianceValue(permuted), invarianceValue(canonical));
  assert.equal(invarianceRoot(permuted), invarianceRoot(canonical));
});

test('invarianceRoot preserves order sensitivity for changes and hitIds', () => {
  const base = makeWorld();
  const reorderedChanges = makeWorld({
    changes: [...base.changes].reverse(),
  });
  assert.notEqual(invarianceRoot(reorderedChanges), invarianceRoot(base));

  const reorderedHits = makeWorld({
    obligations: [
      {
        ...base.obligations[0],
        hitIds: [...base.obligations[0].hitIds].reverse(),
      },
      base.obligations[1],
    ],
  });
  assert.notEqual(invarianceRoot(reorderedHits), invarianceRoot(base));
});

function makeHardeningWorld(overrides = {}) {
  return {
    format: 'knolo.kite.world.v1',
    stateRoot: 'sha256-state',
    semanticRoot: null,
    question: 'Does policy hold?',
    asOf: null,
    bounds: {
      maxCounterfactualChanges: 2,
      maxGraphNodes: 64,
      maxRetrievals: 8,
      maxVariants: 4,
    },
    obligations: [
      {
        id: 'ob-1',
        kind: 'support',
        met: true,
        sources: ['src-b', 'src-a'],
        hitIds: ['hit-1'],
      },
    ],
    changes: [
      {
        id: 'ch-1',
        kind: 'add',
        obligationId: 'ob-1',
      },
    ],
    completeness: {
      declarations: [
        {
          id: 'decl-1',
          collection: 'col-a',
          signed: true,
        },
      ],
    },
    rules: {
      format: 'knolo.kite.rules.v1',
      proposition: 'P',
      support: ['ob-1'],
      oppose: [],
      require: ['ob-1'],
      conflicts: [],
      completeness: [
        {
          id: 'decl-1',
          collection: 'col-a',
          obligationId: 'ob-1',
        },
      ],
    },
    ...overrides,
  };
}

function assertKiteGraphInvalid(fn) {
  assert.throws(
    fn,
    (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
  );
}

test('invariance rejects huge sparse arrays in O(1) and enforces cumulative element budget', () => {
  const sparse = new Array(1e8);
  const start = performance.now();
  assertKiteGraphInvalid(() =>
    invarianceValue(makeHardeningWorld({ obligations: sparse }))
  );
  const elapsedMs = performance.now() - start;
  assert.ok(elapsedMs < 200, `Expected O(1) rejection, took ${elapsedMs}ms`);

  assertKiteGraphInvalid(() =>
    invarianceValue(makeHardeningWorld({ changes: new Array(1e8) }))
  );

  // Exercise cumulative MAX_ELEMENTS (200_000) across multiple valid-length (<= 100_000) arrays.
  const validChunk = Array.from({ length: 70_000 }, () => 'ob-1');
  const baseRules = makeHardeningWorld().rules;
  assertKiteGraphInvalid(() =>
    invarianceValue(
      makeHardeningWorld({
        rules: {
          ...baseRules,
          support: validChunk,
          oppose: validChunk,
          require: validChunk,
        },
      })
    )
  );
});

test('invariance rejects Proxy arrays with fabricated or invalid length values', () => {
  const stringLenProxy = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return 'evil';
      return Reflect.get(target, prop, receiver);
    },
  });
  // On unhardened code, new Array('evil') fabricates ['evil'] and bypasses the loop.
  assertKiteGraphInvalid(() =>
    invarianceValue(
      makeHardeningWorld({
        rules: {
          ...makeHardeningWorld().rules,
          require: stringLenProxy,
        },
      })
    )
  );

  for (const badLen of [-1, 1.5, 2 ** 32, Number.NaN, Symbol('len')]) {
    const proxy = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') return badLen;
        return Reflect.get(target, prop, receiver);
      },
    });
    assertKiteGraphInvalid(() =>
      invarianceValue(makeHardeningWorld({ changes: proxy }))
    );
  }
});

test('invariance rejects Proxy arrays whose length mutates mid-validation (TOCTOU)', () => {
  let reads = 0;
  const mutating = new Proxy(['ob-1'], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        reads += 1;
        return reads === 1 ? 1 : 2;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assertKiteGraphInvalid(() =>
    invarianceValue(
      makeHardeningWorld({
        rules: {
          ...makeHardeningWorld().rules,
          support: mutating,
        },
      })
    )
  );
});

test('invariance wraps revoked Proxies and hostile throwing getters in KiteError', () => {
  const { proxy: revoked, revoke } = Proxy.revocable(makeHardeningWorld(), {});
  revoke();
  assertKiteGraphInvalid(() => invarianceValue(revoked));

  const hostileError = new Error('boom');
  Object.defineProperty(hostileError, 'message', {
    get() {
      throw new Error('message getter threw');
    },
  });
  const throwingWorld = makeHardeningWorld();
  Object.defineProperty(throwingWorld, 'question', {
    enumerable: true,
    get() {
      throw hostileError;
    },
  });
  assertKiteGraphInvalid(() => invarianceValue(throwingWorld));
});

test('invariance rejects non-plain objects and accepts null-prototype plain records', () => {
  assertKiteGraphInvalid(() => invarianceValue(new Date()));
  class CustomWorld {}
  const classWorld = Object.assign(new CustomWorld(), makeHardeningWorld());
  assertKiteGraphInvalid(() => invarianceValue(classWorld));
  assertKiteGraphInvalid(() =>
    invarianceValue(makeHardeningWorld({ bounds: new Map() }))
  );

  const plainWorld = makeHardeningWorld();
  const nullProtoWorld = Object.assign(Object.create(null), plainWorld);
  assert.equal(invarianceRoot(nullProtoWorld), invarianceRoot(plainWorld));
  assert.deepEqual(
    invarianceValue(nullProtoWorld),
    invarianceValue(plainWorld)
  );
});
