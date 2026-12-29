import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  inspectKnowledgeRuntimeV5,
  verifyKnowledgeRuntimeDiagnosticsV5,
} from '../dist/index.js';

test('V5 runtime diagnostics rejects reparented exotic built-ins', () => {
  const image = createKnowledgeImageV5({
    actor: 'diag-exotic-test',
    sequence: 1,
    objects: [
      { kind: 'chunk', bytes: Buffer.from('hello world'), meta: { source: 'a.txt' } },
    ],
  });

  const diag = inspectKnowledgeRuntimeV5({ image: image.bytes });
  verifyKnowledgeRuntimeDiagnosticsV5({ image: image.bytes }, diag);

  const reparentedInput = Object.assign(new Date(), { image: image.bytes });
  Object.setPrototypeOf(reparentedInput, Object.prototype);
  assert.throws(() => inspectKnowledgeRuntimeV5(reparentedInput));

  const reparentedDiag = Object.assign(new Map(), diag);
  Object.setPrototypeOf(reparentedDiag, Object.prototype);
  assert.throws(() =>
    verifyKnowledgeRuntimeDiagnosticsV5({ image: image.bytes }, reparentedDiag)
  );
});
