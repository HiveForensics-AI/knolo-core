import assert from 'node:assert/strict';
import test from 'node:test';
import { KiteError } from '../dist/kite/errors.js';
import { invarianceRoot, invarianceValue } from '../dist/kite/invariance.js';

function makeValidWorld(overrides = {}) {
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

test('invariance rejects huge sparse arrays in O(1) without O(len) allocation', () => {
  const sparse = new Array(1e8);
  const start = performance.now();
  assertKiteGraphInvalid(() =>
    invarianceValue(makeValidWorld({ obligations: sparse }))
  );
  const elapsedMs = performance.now() - start;
  assert.ok(elapsedMs < 200, `Expected O(1) rejection, took ${elapsedMs}ms`);

  assertKiteGraphInvalid(() =>
    invarianceValue(makeValidWorld({ changes: new Array(1e8) }))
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
      makeValidWorld({
        rules: {
          ...makeValidWorld().rules,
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
      invarianceValue(makeValidWorld({ changes: proxy }))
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
      makeValidWorld({
        rules: {
          ...makeValidWorld().rules,
          support: mutating,
        },
      })
    )
  );
});

test('invariance wraps revoked Proxies and hostile throwing getters in KiteError', () => {
  const { proxy: revoked, revoke } = Proxy.revocable(makeValidWorld(), {});
  revoke();
  assertKiteGraphInvalid(() => invarianceValue(revoked));

  const hostileError = new Error('boom');
  Object.defineProperty(hostileError, 'message', {
    get() {
      throw new Error('message getter threw');
    },
  });
  const throwingWorld = makeValidWorld();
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
  const classWorld = Object.assign(new CustomWorld(), makeValidWorld());
  assertKiteGraphInvalid(() => invarianceValue(classWorld));
  assertKiteGraphInvalid(() =>
    invarianceValue(makeValidWorld({ bounds: new Map() }))
  );

  const plainWorld = makeValidWorld();
  const nullProtoWorld = Object.assign(Object.create(null), plainWorld);
  assert.equal(invarianceRoot(nullProtoWorld), invarianceRoot(plainWorld));
  assert.deepEqual(
    invarianceValue(nullProtoWorld),
    invarianceValue(plainWorld)
  );
});
