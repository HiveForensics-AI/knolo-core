import assert from 'node:assert/strict';
import test from 'node:test';
import { semanticArtifactRoot, sha256Text } from '../src/canonicalize.mjs';

test('semanticArtifactRoot rejects cycles, depth overflow, sparse arrays, non-finite numbers, and exotic objects', () => {
  const cyc = {};
  cyc.self = cyc;
  assert.throws(() => semanticArtifactRoot(cyc), /circular/);

  let deep = {};
  for (let i = 0; i < 140; i += 1) deep = { a: deep };
  assert.throws(() => semanticArtifactRoot(deep), /depth exceeded/);

  const sparseProto = Object.create(Array.prototype);
  sparseProto[1] = 2;
  const sparse = Object.setPrototypeOf([1, , 3], sparseProto);
  assert.throws(() => semanticArtifactRoot(sparse), /sparse/);

  assert.throws(() => semanticArtifactRoot({ v: Number.NaN }), /non-finite/);
  assert.throws(() => semanticArtifactRoot({ v: Number.POSITIVE_INFINITY }), /non-finite/);
  assert.throws(() => semanticArtifactRoot({ v: 1n }), /unsupported type/);

  const strippedErr = Object.setPrototypeOf(new Error('x'), null);
  const tagSpoofedErr = Object.defineProperty(
    Object.setPrototypeOf(new Error('y'), null),
    Symbol.toStringTag,
    { value: 'Object', configurable: true }
  );
  for (const exotic of [new Date(), new Map(), strippedErr, tagSpoofedErr]) {
    assert.throws(() => semanticArtifactRoot(exotic), /exotic/);
  }

  const ok = semanticArtifactRoot({ b: -0, a: [1, 2] });
  assert.equal(ok.canonical, '{"a":[1,2],"b":0}');
  assert.match(ok.root, /^sha256-[0-9a-f]{64}$/);
});

test('sha256Text requires string input', () => {
  assert.match(sha256Text('hello'), /^sha256-[0-9a-f]{64}$/);
  for (const bad of [null, undefined, 123, {}]) {
    assert.throws(() => sha256Text(bad), TypeError);
  }
});
