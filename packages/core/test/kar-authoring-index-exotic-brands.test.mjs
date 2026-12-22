import assert from 'node:assert/strict';
import test from 'node:test';
import {
  produceCegSource,
  rebuildCegSource,
} from '../dist/experimental/kar/authoring/index.js';

test('produceCegSource and rebuildCegSource reject reparented exotic built-ins', async () => {
  const reparentedOutput = Object.assign(new Date(), {
    format: 'ceg-source-1',
    concepts: {},
    evidence: {},
    relations: [],
    bindings: [],
  });
  Object.setPrototypeOf(reparentedOutput, Object.prototype);

  const produced = await produceCegSource({
    id: 'test-prod',
    version: '1',
    async produce() {
      return reparentedOutput;
    },
  });
  assert.ok(produced.diagnostics.some((d) => d.code === 'CEG_SOURCE_INVALID'));

  const reparentedInput = Object.assign(new Map(), {
    source: { format: 'ceg-source-1' },
    image: new Uint8Array(),
  });
  Object.setPrototypeOf(reparentedInput, null);
  const rebuilt = rebuildCegSource(reparentedInput);
  assert.equal(rebuilt.compilation.ok, false);
});
