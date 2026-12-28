import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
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
  FinalizationRegistry: () => new FinalizationRegistry(() => {}),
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
  WeakRef: () => new WeakRef({}),
  WeakSet: () => new WeakSet(),
  'Map subclass': () => new (class extends Map {})(),
};

const moduleUrl = JSON.stringify(
  new URL('../dist/utils/builtin_slots.js', import.meta.url).href
);

// The module reads the built-in methods while it loads, so a script has to
// change them first. It gets its own process, and this one keeps its built-ins.
function runInOwnProcess(script) {
  const child = spawnSync(
    process.execPath,
    ['--input-type=module', '--eval', script],
    { encoding: 'utf8' }
  );
  assert.equal(child.status, 0, child.stderr);
  return JSON.parse(child.stdout);
}

const countProbes = `
  const { valueOf } = Boolean.prototype;
  let probes = 0;
  Boolean.prototype.valueOf = function () {
    probes += 1;
    return Reflect.apply(valueOf, this, []);
  };
  const { createBuiltInSlotCheck, hasBuiltInSlot } = await import(${moduleUrl});
  process.getBuiltinModule = undefined;
  const probeCheck = createBuiltInSlotCheck();
`;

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
  const results = runInOwnProcess(`${countProbes}
    const results = [hasBuiltInSlot, probeCheck].map((check) => {
      probes = 0;
      return { found: check({ id: 1 }), probes };
    });
    console.log(JSON.stringify(results));
  `);
  assert.deepEqual(results, [
    { found: false, probes: 0 },
    { found: false, probes: 1 },
  ]);
});

test('a repeated check of the same object needs no probe and stays right', () => {
  const result = runInOwnProcess(`${countProbes}
    const plain = { id: 1 };
    const map = new Map();
    const first = [probeCheck(plain), probeCheck(map)];
    Object.setPrototypeOf(plain, Map.prototype);
    Object.setPrototypeOf(map, Object.prototype);
    probes = 0;
    const again = [probeCheck(plain)];
    const repeated = probes;
    again.push(probeCheck(map));
    console.log(JSON.stringify({ first, again, repeated }));
  `);
  assert.deepEqual(result, {
    first: [false, true],
    again: [false, true],
    repeated: 0,
  });
});

test('a rejected Promise is found and does not stay unhandled', async (t) => {
  const unhandled = [];
  const listen = (reason) => unhandled.push(reason.message);
  process.on('unhandledRejection', listen);
  t.after(() => process.off('unhandledRejection', listen));
  for (const [source, check] of checks) {
    const rejected = Promise.reject(new Error(source));
    assert.equal(check(Object.setPrototypeOf(rejected, null)), true, source);
  }
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(unhandled, []);
});

test('the check leaves Error.stackTraceLimit as it was', () => {
  const own = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
  try {
    for (const writable of [true, false]) {
      Object.defineProperty(Error, 'stackTraceLimit', {
        ...own,
        value: 7,
        writable,
      });
      for (const [source, check] of checks) {
        assert.equal(check({ id: 1 }), false, source);
        assert.equal(check(new WeakRef({})), true, source);
        assert.equal(Error.stackTraceLimit, 7, source);
      }
    }
  } finally {
    Object.defineProperty(Error, 'stackTraceLimit', own);
  }
});

// The Promise of React Native is such a Promise.
test('plain objects have no slot where Promise.prototype.then accepts any object', () => {
  const found = runInOwnProcess(`
    process.getBuiltinModule = undefined;
    const { then } = Promise.prototype;
    Promise.prototype.then = function (...args) {
      if (this instanceof Promise) return Reflect.apply(then, this, args);
      return new this.constructor(() => {});
    };
    const { hasBuiltInSlot } = await import(${moduleUrl});
    const values = [{ id: 1 }, Promise.resolve(1), new Map()];
    console.log(JSON.stringify(values.map((value) => hasBuiltInSlot(value))));
  `);
  assert.deepEqual(found, [false, true, true]);
});
