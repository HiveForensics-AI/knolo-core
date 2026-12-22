import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  createBuiltInSlotCheck,
  hasBuiltInSlot,
} from '../dist/utils/builtin_slots.js';

function withoutHostChecks(run) {
  const own = Object.getOwnPropertyDescriptor(process, 'getBuiltinModule');
  Object.defineProperty(process, 'getBuiltinModule', {
    configurable: true,
    value: undefined,
  });
  try {
    return run();
  } finally {
    if (own) Object.defineProperty(process, 'getBuiltinModule', own);
    else delete process.getBuiltinModule;
  }
}

const probeCheck = withoutHostChecks(createBuiltInSlotCheck);
const checks = [
  ['host', hasBuiltInSlot],
  ['probes', probeCheck],
];

const builtIns = {
  ArrayBuffer: () => new ArrayBuffer(2),
  BigInt: () => Object(1n),
  Boolean: () => new Boolean(false),
  DataView: () => new DataView(new ArrayBuffer(2)),
  Date: () => new Date(0),
  'invalid Date': () => new Date(Number.NaN),
  Map: () => new Map([['a', 1]]),
  'Map from another realm': () => vm.runInNewContext('new Map()'),
  Number: () => new Number(0),
  Promise: () => Promise.resolve(1),
  RegExp: () => /a/g,
  Set: () => new Set([1]),
  SharedArrayBuffer: () => new SharedArrayBuffer(2),
  String: () => new String('a'),
  Symbol: () => Object(Symbol('a')),
  Uint8Array: () => new Uint8Array(2),
  WeakMap: () => new WeakMap(),
  WeakSet: () => new WeakSet(),
  'Map subclass': () => new (class extends Map {})(),
};

test('built-in slots are found with and without host checks, also behind another prototype', () => {
  for (const [name, create] of Object.entries(builtIns)) {
    const relabeled = create();
    Object.defineProperty(relabeled, Symbol.toStringTag, { value: 'Object' });
    const variants = {
      'as created': create(),
      'with Object.prototype': Object.setPrototypeOf(
        create(),
        Object.prototype
      ),
      'without a prototype': Object.setPrototypeOf(create(), null),
      'with another tag': relabeled,
    };
    for (const [variant, value] of Object.entries(variants)) {
      for (const [source, check] of checks) {
        assert.equal(check(value), true, `${source}: ${name} ${variant}`);
      }
    }
  }
});

test('plain objects, forged prototypes, and proxies have no built-in slot', () => {
  let traps = 0;
  const count = () => {
    traps += 1;
    return undefined;
  };
  const values = {
    'plain object': { a: 1 },
    'null prototype': Object.create(null),
    'frozen object': Object.freeze({ a: 1 }),
    'class instance': new (class Box {})(),
    'forged Map': Object.create(Map.prototype),
    'forged tag': { [Symbol.toStringTag]: 'Map' },
    'object from another realm': vm.runInNewContext('({ a: 1 })'),
    'proxy of a Map': new Proxy(new Map(), {
      get: count,
      getOwnPropertyDescriptor: count,
      getPrototypeOf: () => {
        traps += 1;
        return null;
      },
    }),
  };
  for (const [name, value] of Object.entries(values)) {
    for (const [source, check] of checks) {
      assert.equal(check(value), false, `${source}: ${name}`);
    }
  }
  assert.equal(traps, 0, 'the check must not run proxy traps');
});

test('the host check does not pay for one error per built-in type', (t) => {
  if (typeof process.getBuiltinModule !== 'function') {
    t.skip('process.getBuiltinModule needs Node 20.16 or 22.3');
    return;
  }
  const values = Array.from({ length: 2000 }, (_, id) => ({ id }));
  const time = (check) => {
    const start = performance.now();
    for (const value of values) assert.equal(check(value), false);
    return performance.now() - start;
  };
  time(hasBuiltInSlot);
  const host = time(hasBuiltInSlot);
  const probes = time(probeCheck);
  // Measured ratio: several hundred. The bound only has to catch a fallback.
  assert.ok(host * 5 < probes, `host ${host} ms, probes ${probes} ms`);
});
