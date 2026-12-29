import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { KiteError, invarianceRoot } from '../dist/kite/index.js';
import { invarianceValue } from '../dist/kite/invariance.js';

function makeArgumentsObject(extra) {
  const args = (function () {
    return arguments;
  })();
  Object.assign(args, extra);
  return args;
}

function stripProto(value, extra) {
  Object.setPrototypeOf(value, Object.prototype);
  if (extra) Object.assign(value, extra);
  return value;
}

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
        hitIds: ['hit-1'],
        sources: ['a.txt'],
      },
    ],
    rules: {
      format: 'knolo-kite-rules-1',
      proposition: 'payment approved',
      support: ['ob-1'],
      oppose: [],
      require: ['ob-1'],
      conflicts: [],
      completeness: [],
    },
    completeness: {
      format: 'knolo-kite-completeness-1',
      declarations: [],
    },
    changes: [],
    bounds: {
      maxCounterfactualChanges: 2,
      maxGraphNodes: 5000,
      maxRetrievals: 64,
      maxVariants: 2048,
    },
    ...overrides,
  };
}

test('invarianceValue and invarianceRoot reject exotic built-in objects without instanceof Error', () => {
  const valid = makeWorld();
  const rejected = Promise.reject(new Error('ignored'));
  rejected.catch(() => {});

  const exotics = [
    Object.assign(new Date(), valid),
    Object.assign(new Map(), valid),
    Object.assign(new Error('boom'), valid),
    Object.assign(vm.runInNewContext('new Error("cross")'), valid),
    Object.assign(rejected, valid),
    makeArgumentsObject(valid),
    stripProto(new Map(), valid),
    stripProto(new Error('stripped'), valid),
    stripProto(vm.runInNewContext('new Error("stripped-cross")'), valid),
    Object.defineProperty({ ...valid }, Symbol.toStringTag, {
      value: 'Spoofed',
      configurable: true,
    }),
  ];

  for (const exotic of exotics) {
    assert.throws(
      () => invarianceRoot(exotic),
      (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
    );
  }

  // Nested exotic record in bounds must also fail closed.
  const exoticBounds = stripProto(new Error('stripped-bounds'), valid.bounds);
  assert.throws(
    () => invarianceValue(makeWorld({ bounds: exoticBounds })),
    (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
  );

  // Null-prototype plain world stays accepted.
  const nullProtoWorld = Object.assign(Object.create(null), valid);
  assert.equal(invarianceRoot(nullProtoWorld), invarianceRoot(valid));
});

test('invarianceRoot fails closed when an input array length mutates during traversal', () => {
  const valid = makeWorld();
  const growingSupport = ['ob-1'];
  Object.defineProperty(growingSupport, 0, {
    enumerable: true,
    configurable: true,
    get() {
      growingSupport.push('ob-injected');
      return 'ob-1';
    },
  });
  assert.throws(
    () =>
      invarianceRoot(
        makeWorld({ rules: { ...valid.rules, support: growingSupport } })
      ),
    (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
  );

  const shrinkingSupport = ['ob-1', 'ob-2'];
  Object.defineProperty(shrinkingSupport, 0, {
    enumerable: true,
    configurable: true,
    get() {
      shrinkingSupport.length = 1;
      return 'ob-1';
    },
  });
  assert.throws(
    () =>
      invarianceRoot(
        makeWorld({ rules: { ...valid.rules, support: shrinkingSupport } })
      ),
    (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
  );
});
