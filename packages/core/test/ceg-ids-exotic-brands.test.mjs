import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { cegBindingId } from '../dist/experimental/kar/authoring/index.js';

const BASE_PARTS = {
  nodeId: 'sha256-' + 'a'.repeat(64),
  evidenceId: 'ev-1',
  requirements: ['r1', 'r2'],
  authority: 1,
  unauthorized: null,
  validFrom: null,
  validUntil: null,
  provenance: null,
};

function stripProtoClean(value, proto = Object.prototype) {
  for (const key of Object.getOwnPropertyNames(value)) {
    try {
      delete value[key];
    } catch {
      // Ignore non-configurable built-in keys such as RegExp.lastIndex.
    }
  }
  Object.setPrototypeOf(value, proto);
  Object.assign(value, BASE_PARTS);
  return value;
}

test('cegBindingId rejects prototype-stripped built-ins and cross-realm Errors without instanceof Error', () => {
  const rejected = Promise.reject(new Error('ignored'));
  rejected.catch(() => {});

  const exoticInputs = [
    stripProtoClean(new Date()),
    stripProtoClean(new Map()),
    stripProtoClean(new Set()),
    stripProtoClean(new WeakMap()),
    stripProtoClean(new WeakSet()),
    stripProtoClean(new Error('same-realm')),
    stripProtoClean(vm.runInNewContext('new Error("cross-realm")')),
    stripProtoClean(new Error('null-proto'), null),
    stripProtoClean(vm.runInNewContext('new Error("cross-null")'), null),
    stripProtoClean(rejected),
    stripProtoClean(new Uint8Array(0)),
    stripProtoClean(new ArrayBuffer(0)),
    stripProtoClean(new DataView(new ArrayBuffer(0))),
    stripProtoClean(Object(true)),
    stripProtoClean(Object(1)),
    stripProtoClean(Object(Symbol('s'))),
    stripProtoClean(Object(1n)),
  ];

  for (const exotic of exoticInputs) {
    assert.throws(() => cegBindingId(exotic), TypeError);
  }

  // Genuine plain and null-prototype objects remain accepted.
  const expected = cegBindingId(BASE_PARTS);
  assert.equal(
    cegBindingId(Object.assign(Object.create(null), BASE_PARTS)),
    expected
  );
});
