import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  inspectKnowledgeRuntimeV5,
  inspectKnowledgeStudioManagementV5,
} from '../dist/index.js';

test('inspectKnowledgeRuntimeV5 fails closed on falsy malformed optional artifacts', () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('diag'),
        meta: {},
      },
    ],
  });

  for (const field of ['queryIndex', 'queryHistory', 'run', 'replayState']) {
    for (const invalid of [null, false, 0, '']) {
      assert.throws(() =>
        inspectKnowledgeRuntimeV5({ image, [field]: invalid })
      );
    }
  }
  assert.throws(() => inspectKnowledgeStudioManagementV5({ image, run: null }));

  const baseline = inspectKnowledgeRuntimeV5({ image });
  assert.equal(baseline.valid, true);
  assert.equal(baseline.run, undefined);
});
