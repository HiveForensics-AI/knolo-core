import assert from 'node:assert/strict';
import test from 'node:test';
import { CEG_LIMITS } from '../dist/experimental/kar/authoring/constants.js';
import { interpretCegSource } from '../dist/experimental/kar/authoring/model.js';

test('interpretCegSource rejects sparse holes in relations and bindings arrays', () => {
  const sparseRelations = new Array(2);
  sparseRelations[1] = { from: 'a', type: 'supports', to: 'b' };
  const relRes = interpretCegSource(
    {
      format: 'ceg-source-1',
      concepts: { a: {}, b: {} },
      evidence: {},
      relations: sparseRelations,
      bindings: [],
      requirements: [],
    },
    CEG_LIMITS
  );
  assert.equal(relRes.ok, false);
  assert.ok(relRes.diagnostics.some((d) => d.path === 'relations[0]'));

  const sparseBindings = new Array(2);
  sparseBindings[1] = { concept: 'a', evidence: 'e1', requirements: ['r1'] };
  const bindRes = interpretCegSource(
    {
      format: 'ceg-source-1',
      concepts: { a: {} },
      evidence: { e1: { objectId: 'obj1' } },
      relations: [],
      bindings: sparseBindings,
      requirements: ['r1'],
    },
    CEG_LIMITS
  );
  assert.equal(bindRes.ok, false);
  assert.ok(bindRes.diagnostics.some((d) => d.path === 'bindings[0]'));
});

test('interpretCegSource requires own properties instead of inherited prototype fields', () => {
  const inheritedTop = Object.create({ format: 'ceg-source-1' });
  const topRes = interpretCegSource(inheritedTop, CEG_LIMITS);
  assert.equal(topRes.ok, false);

  const inheritedSelector = Object.create({ objectId: 'obj1' });
  const selRes = interpretCegSource(
    {
      format: 'ceg-source-1',
      concepts: { a: {} },
      evidence: { e1: inheritedSelector },
      relations: [],
      bindings: [],
      requirements: [],
    },
    CEG_LIMITS
  );
  assert.equal(selRes.ok, false);

  const valid = interpretCegSource(
    {
      format: 'ceg-source-1',
      concepts: { a: { label: 'Alpha' } },
      evidence: { e1: { objectId: 'obj1' } },
      relations: [{ from: 'a', type: 'supports', to: 'a' }],
      bindings: [{ concept: 'a', evidence: 'e1', requirements: ['r1'] }],
      requirements: ['r1'],
    },
    CEG_LIMITS
  );
  assert.equal(valid.ok, true);
});
