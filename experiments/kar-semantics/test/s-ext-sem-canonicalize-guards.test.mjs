import assert from 'node:assert/strict';
import test from 'node:test';
import { semanticArtifactRoot, sha256Text } from '../src/canonicalize.mjs';

test('kar-semantics canonicalize rejects cycles, depth overflow, sparse arrays, non-finite numbers, and exotic objects', () => {
  const cyc = {};
  cyc.self = cyc;
  assert.throws(() => semanticArtifactRoot(cyc), /circular/);

  let deep = {};
  for (let i = 0; i < 140; i += 1) deep = { next: deep };
  assert.throws(() => semanticArtifactRoot(deep), /depth exceeded/);

  const sparseProto = Object.create(Array.prototype);
  sparseProto[1] = 2;
  const sparse = Object.setPrototypeOf([1, , 3], sparseProto);
  assert.throws(() => semanticArtifactRoot(sparse), /sparse/);

  assert.throws(() => semanticArtifactRoot({ v: Number.NaN }), /non-finite/);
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

  assert.equal(semanticArtifactRoot({ b: -0, a: 1 }).canonical, '{"a":1,"b":0}');
  assert.throws(() => sha256Text(null), TypeError);
  assert.match(sha256Text('ok'), /^sha256-[0-9a-f]{64}$/);
});
