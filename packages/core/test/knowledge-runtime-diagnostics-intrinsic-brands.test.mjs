import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  inspectKnowledgeRuntimeV5,
} from '../dist/index.js';

test('inspectKnowledgeRuntimeV5 rejects forged Uint8Array and ArrayBuffer prototypes via intrinsic brand checks', () => {
  const forgedU8 = Object.create(Uint8Array.prototype);
  assert.equal(forgedU8 instanceof Uint8Array, true);
  assert.throws(
    () => inspectKnowledgeRuntimeV5({ image: forgedU8 }),
    /Malformed V5 runtime diagnostics image/i
  );

  const forgedAb = Object.create(ArrayBuffer.prototype);
  assert.equal(forgedAb instanceof ArrayBuffer, true);
  assert.throws(
    () => inspectKnowledgeRuntimeV5({ image: forgedAb }),
    /Malformed V5 runtime diagnostics image/i
  );

  // Valid image still inspects cleanly.
  const image = createKnowledgeImageV5({ objects: [] });
  const diagnostics = inspectKnowledgeRuntimeV5({ image });
  assert.equal(diagnostics.valid, true);
  assert.equal(diagnostics.image.stateRoot, image.stateRoot);
});
