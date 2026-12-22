import assert from 'node:assert/strict';
import test from 'node:test';
import { validateModelProposals } from '../dist/experimental/kar/authoring/model-proposals.js';

test('validateModelProposals rejects exotic built-ins and sparse arrays', () => {
  const validOutput = {
    format: 'ceg-model-proposals-1',
    model: { id: 'm1', version: '1' },
    concepts: [],
    relations: [],
    bindings: [],
  };
  assert.equal(validateModelProposals({ output: validOutput }).ok, true);

  const exoticOutput = Object.assign(new Date(), validOutput);
  Object.setPrototypeOf(exoticOutput, Object.prototype);
  assert.equal(validateModelProposals({ output: exoticOutput }).ok, false);

  const sparseConcepts = [,];
  const resSparse = validateModelProposals({
    output: { ...validOutput, concepts: sparseConcepts },
  });
  assert.equal(resSparse.ok, false);
  assert.ok(resSparse.diagnostics.some((d) => d.code === 'CEG_PRODUCER_OUTPUT_INVALID'));
});
