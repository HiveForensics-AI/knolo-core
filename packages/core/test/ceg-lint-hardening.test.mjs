import assert from 'node:assert/strict';
import test from 'node:test';
import { lintCegSource } from '../dist/experimental/kar/authoring/index.js';
import { conceptNodeIds } from '../dist/experimental/kar/authoring/lint.js';

function baseSource(overrides = {}) {
  return {
    format: 'ceg-source-1',
    concepts: { a: { label: 'A' } },
    evidence: { e1: { objectId: 'obj-1' } },
    relations: [],
    bindings: [{ concept: 'a', evidence: 'e1', requirements: ['r1', 'r2'] }],
    requirements: ['r1', 'r2'],
    ...overrides,
  };
}

test('lintCegSource rejects non-record concepts/evidence and handles null options, malformed catalog, and bad requirements without throwing', () => {
  const stringMapDiags = lintCegSource({
    format: 'ceg-source-1',
    concepts: 'abc',
    evidence: 'xyz',
    relations: [],
    bindings: [{ concept: '0', evidence: '0', requirements: [] }],
    requirements: [],
  });
  assert.equal(stringMapDiags.some((d) => d.code === 'CEG_SOURCE_INVALID'), true);

  const nullOptDiags = lintCegSource(baseSource(), null);
  assert.equal(nullOptDiags.some((d) => d.code === 'CEG_SOURCE_INVALID' && d.path === 'options'), true);

  const badCatDiags = lintCegSource(baseSource(), { catalog: {} });
  assert.equal(badCatDiags.some((d) => d.code === 'CEG_SOURCE_INVALID' && d.path === 'catalog'), true);

  const inheritedOpts = Object.create({ catalog: { objects: [] }, plan: 'bad' });
  const inheritedDiags = lintCegSource(baseSource(), inheritedOpts);
  assert.equal(inheritedDiags.some((d) => d.code === 'CEG_EVIDENCE_NOT_FOUND'), false);
  assert.equal(inheritedDiags.some((d) => d.code === 'CEG_PLAN_INVALID'), false);

  const nonIterReqDiags = lintCegSource(baseSource({ requirements: 123 }));
  assert.equal(nonIterReqDiags.some((d) => d.code === 'CEG_SOURCE_INVALID' && d.path === 'requirements'), true);

  const symReqDiags = lintCegSource(baseSource({ requirements: [Symbol('r')] }));
  assert.equal(symReqDiags.some((d) => d.code === 'CEG_SOURCE_INVALID' && d.path === 'requirements[0]'), true);
});

test('lintCegSource handles Symbol binding fields safely, detects reordered duplicate bindings, and avoids delimiter key collisions', () => {
  const symBindDiags = lintCegSource(
    baseSource({
      bindings: [
        { concept: 'a', evidence: 'e1', requirements: [Symbol('r')] },
        { concept: 'a', evidence: 'e1', requirements: ['r1'], authority: Symbol('auth') },
      ],
    }),
  );
  assert.equal(symBindDiags.filter((d) => d.code === 'CEG_SOURCE_INVALID').length, 2);

  const reorderedDupDiags = lintCegSource(
    baseSource({
      bindings: [
        { concept: 'a', evidence: 'e1', requirements: ['r1', 'r2'] },
        { concept: 'a', evidence: 'e1', requirements: ['r2', 'r1'] },
      ],
    }),
  );
  assert.equal(reorderedDupDiags.some((d) => d.code === 'CEG_DUPLICATE_BINDING'), true);

  const nonCollidingDiags = lintCegSource(
    baseSource({
      concepts: { 'a\0b': { label: '1' }, a: { label: '2' }, c: { label: '3' }, 'b\0c': { label: '4' } },
      relations: [
        { from: 'a\0b', type: 't', to: 'c' },
        { from: 'a', type: 'b\0t', to: 'c' },
      ],
      bindings: [],
      requirements: [],
    }),
  );
  assert.equal(nonCollidingDiags.some((d) => d.code === 'CEG_DUPLICATE_RELATION'), false);
});

test('conceptNodeIds preserves __proto__ as an own key and tolerates malformed source input', () => {
  const withProto = baseSource({ concepts: JSON.parse('{"__proto__":{},"a":{}}') });
  const ids = conceptNodeIds(withProto);
  assert.equal(Object.prototype.hasOwnProperty.call(ids, '__proto__'), true);
  assert.equal(Object.prototype.hasOwnProperty.call(ids, 'a'), true);
  assert.deepEqual(conceptNodeIds(null), {});
  assert.deepEqual(conceptNodeIds({ concepts: 'abc' }), {});
});
