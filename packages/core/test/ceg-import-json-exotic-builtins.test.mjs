import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { importJsonGraph } from '../dist/experimental/kar/authoring/index.js';

const FMT = 'ceg-import-map-1';

function stripProto(value, extra = {}, tagObject = false) {
  Object.setPrototypeOf(value, null);
  Object.assign(value, extra);
  if (tagObject) {
    Object.defineProperty(value, Symbol.toStringTag, {
      value: 'Object',
      configurable: true,
    });
  }
  return value;
}

test('importJsonGraph rejects prototype-stripped and Symbol.toStringTag-spoofed built-ins as inputs, mappings, path segments, and rows', () => {
  const validMap = {
    format: FMT,
    concepts: { path: 'nodes', name: 'id', label: 'label' },
  };
  const nodeFields = { id: 'c1', label: 'Concept 1' };

  const rejectedPromise = Promise.reject(new Error('ignored'));
  rejectedPromise.catch(() => {});

  const exoticRows = [
    stripProto(new Map(), nodeFields),
    stripProto(new Set(), nodeFields),
    stripProto(new WeakMap(), nodeFields),
    stripProto(new WeakSet(), nodeFields),
    stripProto(new ArrayBuffer(8), nodeFields),
    stripProto(new SharedArrayBuffer(8), nodeFields),
    stripProto(new Uint8Array(4), nodeFields, true),
    stripProto(new DataView(new ArrayBuffer(8)), nodeFields, true),
    stripProto(new Date(), nodeFields, true),
    stripProto(/abc/, nodeFields, true),
    stripProto(new Error('boom'), nodeFields),
    stripProto(new Error('masked'), nodeFields, true),
    stripProto(new Number(1), nodeFields, true),
    stripProto(new String('s'), nodeFields, true),
    stripProto(new Boolean(true), nodeFields, true),
    stripProto(Object(Symbol('s')), nodeFields, true),
    stripProto(Object(1n), nodeFields, true),
    stripProto(rejectedPromise, nodeFields),
    Object.assign(vm.runInNewContext('new Map()'), nodeFields),
    Object.assign(vm.runInNewContext('new WeakMap()'), nodeFields),
    Object.assign(vm.runInNewContext('new Error("cross")'), nodeFields, {
      [Symbol.toStringTag]: 'Object',
    }),
  ];

  for (const row of exoticRows) {
    const res = importJsonGraph({ nodes: [row] }, validMap);
    assert.equal(res.ok, false);
    assert.equal(
      res.diagnostics.some(
        (d) => d.code === 'CEG_IMPORT_FIELD' && d.path === 'concepts[0]'
      ),
      true
    );
  }

  // Prototype-stripped built-in used as the root input or path segment must fail closed.
  const exoticInput = stripProto(new Map(), { nodes: [nodeFields] });
  const inputRes = importJsonGraph(exoticInput, validMap);
  assert.equal(inputRes.ok, false);
  assert.equal(
    inputRes.diagnostics.some(
      (d) => d.code === 'CEG_IMPORT_FIELD' && d.path === 'nodes'
    ),
    true
  );

  const nestedRes = importJsonGraph(
    { nested: stripProto(new Set(), { nodes: [nodeFields] }) },
    { format: FMT, concepts: { path: 'nested.nodes', name: 'id' } }
  );
  assert.equal(nestedRes.ok, false);
  assert.equal(
    nestedRes.diagnostics.some(
      (d) => d.code === 'CEG_IMPORT_FIELD' && d.path === 'nested.nodes'
    ),
    true
  );

  // Prototype-stripped built-in used as mapping or mapping section must fail closed.
  const exoticMap = stripProto(
    new Error('bad-map'),
    {
      format: FMT,
      concepts: { path: 'nodes', name: 'id' },
    },
    true
  );
  assert.equal(importJsonGraph({ nodes: [nodeFields] }, exoticMap).ok, false);

  const exoticSection = stripProto(new WeakMap(), {
    path: 'nodes',
    name: 'id',
  });
  assert.equal(
    importJsonGraph(
      { nodes: [nodeFields] },
      { format: FMT, concepts: exoticSection }
    ).ok,
    false
  );
});

test('importJsonGraph still accepts plain, null-prototype, and custom-prototype records', () => {
  const validMap = {
    format: FMT,
    concepts: { path: 'nodes', name: 'id', label: 'label' },
  };
  const customProto = Object.assign(Object.create({ label: 'Inherited' }), {
    id: 'custom',
  });
  const nullProto = Object.assign(Object.create(null), {
    id: 'nullp',
    label: 'Own',
  });
  const res = importJsonGraph({ nodes: [customProto, nullProto] }, validMap);
  assert.equal(res.ok, true);
  assert.deepEqual(res.source.concepts.custom, {});
  assert.deepEqual(res.source.concepts.nullp, { label: 'Own' });
});
