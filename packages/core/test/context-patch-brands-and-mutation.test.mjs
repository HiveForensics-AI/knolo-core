import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { makeContextPatch } from '../dist/index.js';

function makeArgumentsObject() {
  return (function () {
    return arguments;
  })();
}

function stripProto(value, extra) {
  Object.setPrototypeOf(value, Object.prototype);
  if (extra) Object.assign(value, extra);
  return value;
}

test('makeContextPatch rejects exotic built-in objects for options and hits without instanceof Error', () => {
  const validHits = [
    { blockId: 1, score: 1, text: 'Valid hit text.', source: 'doc-1' },
  ];
  const rejected = Promise.reject(new Error('ignored'));
  rejected.catch(() => {});

  const exotics = [
    new Date(),
    new Map(),
    new Set(),
    /abc/,
    new Error('boom'),
    vm.runInNewContext('new Error("cross")'),
    rejected,
    new Uint8Array([1]),
    makeArgumentsObject(),
    stripProto(new Map(), { budget: 'mini', text: 'spoofed' }),
    stripProto(new Date(), { budget: 'mini', text: 'spoofed' }),
    stripProto(new Error('stripped'), { budget: 'mini', text: 'spoofed' }),
    stripProto(vm.runInNewContext('new Error("stripped-cross")'), {
      budget: 'mini',
      text: 'spoofed',
    }),
    Object.defineProperty(
      { budget: 'mini', text: 'spoofed' },
      Symbol.toStringTag,
      {
        value: 'Spoofed',
        configurable: true,
      }
    ),
  ];

  for (const exotic of exotics) {
    assert.throws(() => makeContextPatch(validHits, exotic), TypeError);
    assert.throws(() => makeContextPatch([exotic]), TypeError);
  }
});

test('makeContextPatch fails closed if hits array length mutates during traversal', () => {
  const growing = [
    {
      blockId: 1,
      score: 1,
      get text() {
        growing.push({ blockId: 2, score: 1, text: 'injected' });
        return 'first hit text';
      },
    },
  ];
  assert.throws(() => makeContextPatch(growing), /mutated/i);

  const shrinking = [
    {
      blockId: 1,
      score: 1,
      text: 'first hit text',
      get source() {
        shrinking.pop();
        return 'doc-1';
      },
    },
    { blockId: 2, score: 1, text: 'second hit text' },
  ];
  assert.throws(() => makeContextPatch(shrinking), /mutated/i);
});
