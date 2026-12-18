import assert from 'node:assert/strict';
import test from 'node:test';
import { validateCegSource } from '../dist/kar/authoring/index.js';

test('validateCegSource rejects prototype-inherited documents, boxed strings, sparse arrays, and cyclic graphs', () => {
  const inherited = Object.create({ format: 'ceg-source-1' });
  const rInherited = validateCegSource(inherited);
  assert.equal(rInherited.ok, false);
  assert.equal(rInherited.diagnostics.length, 1);
  assert.equal(rInherited.diagnostics[0].code, 'CEG_SOURCE_INVALID');

  const boxed = new String('format: ceg-source-1');
  const rBoxed = validateCegSource(boxed);
  assert.equal(rBoxed.ok, false);
  assert.equal(rBoxed.diagnostics.length, 1);
  assert.equal(rBoxed.diagnostics[0].code, 'CEG_SOURCE_INVALID');

  const nestedInherited = {
    format: 'ceg-source-1',
    concepts: Object.create({ customer: { label: 'Customer' } }),
    evidence: {},
    relations: [],
    bindings: [],
    requirements: [],
  };
  const rNested = validateCegSource(nestedInherited);
  assert.equal(rNested.ok, false);
  assert.equal(rNested.diagnostics[0].code, 'CEG_SOURCE_INVALID');

  const sparseRelations = new Array(1);
  const rSparse = validateCegSource({
    format: 'ceg-source-1',
    concepts: {},
    evidence: {},
    relations: sparseRelations,
    bindings: [],
    requirements: [],
  });
  assert.equal(rSparse.ok, false);
  assert.equal(rSparse.diagnostics[0].code, 'CEG_SOURCE_INVALID');

  const cyclic = {
    format: 'ceg-source-1',
    concepts: {},
    evidence: {},
    relations: [],
    bindings: [],
    requirements: [],
  };
  cyclic.concepts.self = cyclic;
  const rCyclic = validateCegSource(cyclic);
  assert.equal(rCyclic.ok, false);
  assert.equal(rCyclic.diagnostics[0].code, 'CEG_SOURCE_INVALID');

  // Plain valid object and null-prototype plain object remain accepted.
  const valid = Object.assign(Object.create(null), {
    format: 'ceg-source-1',
    concepts: {},
    evidence: {},
    relations: [],
    bindings: [],
    requirements: [],
  });
  assert.equal(validateCegSource(valid).ok, true);
});
