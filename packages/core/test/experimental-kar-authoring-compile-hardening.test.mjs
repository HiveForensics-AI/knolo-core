import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compileCegSource,
  serializeCegBuild,
} from '../dist/experimental/kar/authoring/compile.js';

test('compileCegSource fails closed on non-plain inputs, throwing getters, and malformed caller catalogs', () => {
  for (const bad of [null, undefined, 'str', 123, [], new Date(), new Map()]) {
    const res = compileCegSource(bad);
    assert.equal(res.ok, false);
    assert.equal(res.diagnostics[0].code, 'CEG_SOURCE_INVALID');
  }

  const throwingInput = {
    get source() { throw new Error('boom'); },
  };
  const resThrow = compileCegSource(throwingInput);
  assert.equal(resThrow.ok, false);
  assert.equal(resThrow.diagnostics[0].code, 'CEG_SOURCE_INVALID');

  // Inherited catalog on prototype must NOT be read as an own catalog
  const proto = { catalog: { stateRoot: 'a', objectRoot: 'b', commitDigest: 'c', knowledgeRoot: 'd' } };
  const derived = Object.create(proto);
  assert.equal(compileCegSource(derived).ok, false);

  // Malformed own catalog fails closed
  const badCatalogRes = compileCegSource({
    source: {
      format: 'ceg-source-1',
      concepts: { a: {} },
      evidence: {},
      relations: [],
      bindings: [],
    },
    image: new Uint8Array(0),
    catalog: { stateRoot: '' },
  });
  assert.equal(badCatalogRes.ok, false);
  assert.equal(badCatalogRes.diagnostics[0].code, 'CEG_SOURCE_INVALID');
});

test('serializeCegBuild rejects non-plain records and missing format/identity', () => {
  for (const bad of [null, undefined, 42, [], new Date(), {}, { format: 'wrong', identity: {} }]) {
    assert.throws(() => serializeCegBuild(bad), TypeError);
  }
  const serialized = serializeCegBuild({
    format: 'ceg-build-1',
    identity: { semanticRoot: 'sha256-0' },
  });
  assert.equal(serialized.endsWith('\n'), true);
});
