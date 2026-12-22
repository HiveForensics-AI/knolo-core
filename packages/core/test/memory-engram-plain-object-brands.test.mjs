import assert from 'node:assert/strict';
import test from 'node:test';
import { createMemoryId, normalizeMemoryInput } from '../dist/index.js';

function makeArguments(...args) {
  return arguments;
}

function stripProto(value, props = {}) {
  Object.setPrototypeOf(value, null);
  return Object.assign(value, props);
}

test('engram object validation rejects arguments objects and prototype-stripped built-ins', () => {
  const argsInput = makeArguments();
  argsInput.kind = 'fact';
  argsInput.text = 'hello';
  argsInput.ts = 1;
  argsInput.actor = 'alice';

  const strippedError = stripProto(new Error('boom'), {
    kind: 'fact',
    text: 'hello',
    ts: 1,
    actor: 'alice',
  });
  const spoofedTagError = stripProto(new Error('spoof'), {
    kind: 'fact',
    text: 'hello',
    ts: 1,
    actor: 'alice',
    [Symbol.toStringTag]: 'Object',
  });
  const throwingTag = {
    kind: 'fact',
    text: 'hello',
    ts: 1,
    actor: 'alice',
    get [Symbol.toStringTag]() {
      throw new Error('tag boom');
    },
  };

  const spoofedTagArguments = makeArguments();
  spoofedTagArguments.kind = 'fact';
  spoofedTagArguments.text = 'hello';
  spoofedTagArguments.ts = 1;
  spoofedTagArguments.actor = 'alice';
  Object.defineProperty(spoofedTagArguments, Symbol.toStringTag, {
    value: 'Object',
    enumerable: false,
    configurable: true,
  });

  const nonEnumerableTagError = stripProto(new Error('hidden-tag'), {
    kind: 'fact',
    text: 'hello',
    ts: 1,
    actor: 'alice',
  });
  Object.defineProperty(nonEnumerableTagError, Symbol.toStringTag, {
    value: 'Object',
    enumerable: false,
    configurable: true,
  });

  const nonPlainObjects = [
    argsInput,
    spoofedTagArguments,
    strippedError,
    spoofedTagError,
    nonEnumerableTagError,
    throwingTag,
    stripProto(new Date(0), {
      kind: 'fact',
      text: 'hello',
      ts: 1,
      actor: 'alice',
    }),
    stripProto(/pattern/, {
      kind: 'fact',
      text: 'hello',
      ts: 1,
      actor: 'alice',
    }),
    stripProto(new Map(), {
      kind: 'fact',
      text: 'hello',
      ts: 1,
      actor: 'alice',
    }),
    stripProto(new Set(), {
      kind: 'fact',
      text: 'hello',
      ts: 1,
      actor: 'alice',
    }),
    stripProto(new WeakMap(), {
      kind: 'fact',
      text: 'hello',
      ts: 1,
      actor: 'alice',
    }),
    stripProto(new WeakSet(), {
      kind: 'fact',
      text: 'hello',
      ts: 1,
      actor: 'alice',
    }),
    stripProto(new ArrayBuffer(4), {
      kind: 'fact',
      text: 'hello',
      ts: 1,
      actor: 'alice',
    }),
    stripProto(new Uint8Array(4), {
      kind: 'fact',
      text: 'hello',
      ts: 1,
      actor: 'alice',
    }),
    stripProto(new DataView(new ArrayBuffer(4)), {
      kind: 'fact',
      text: 'hello',
      ts: 1,
      actor: 'alice',
    }),
    stripProto(new String('s'), {
      kind: 'fact',
      text: 'hello',
      ts: 1,
      actor: 'alice',
    }),
    stripProto(new Number(1), {
      kind: 'fact',
      text: 'hello',
      ts: 1,
      actor: 'alice',
    }),
    stripProto(new Boolean(true), {
      kind: 'fact',
      text: 'hello',
      ts: 1,
      actor: 'alice',
    }),
    stripProto(Object(Symbol('s')), {
      kind: 'fact',
      text: 'hello',
      ts: 1,
      actor: 'alice',
    }),
    stripProto(Object(1n), {
      kind: 'fact',
      text: 'hello',
      ts: 1,
      actor: 'alice',
    }),
  ];

  for (const candidate of nonPlainObjects) {
    assert.throws(
      () => normalizeMemoryInput(candidate),
      /^Error: Memory input must be an object\.$/
    );
    assert.throws(
      () => normalizeMemoryInput({ kind: 'fact', text: 'hello' }, candidate),
      /^Error: Memory provenance must be an object\.$/
    );
    assert.throws(
      () => createMemoryId(candidate),
      /^Error: Memory id input must be an object\.$/
    );
  }
});

test('engram object validation still accepts null-prototype and ordinary plain objects', () => {
  const nullProtoInput = Object.assign(Object.create(null), {
    kind: 'fact',
    text: 'null proto ok',
  });
  const nullProtoProvenance = Object.assign(Object.create(null), {
    ts: 42,
    actor: 'alice',
  });

  const engram = normalizeMemoryInput(nullProtoInput, nullProtoProvenance);
  assert.equal(engram.ts, 42);
  assert.equal(engram.actor, 'alice');
  assert.equal(
    engram.id,
    createMemoryId(
      Object.assign(Object.create(null), {
        kind: 'fact',
        text: 'null proto ok',
        ts: 42,
        actor: 'alice',
      })
    )
  );
});
