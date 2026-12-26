import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  createKnowledgeRunV1,
  inspectKnowledgeRuntimeV5,
  inspectKnowledgeStudioManagementV5,
} from '../dist/index.js';

test('an artifact under another name is not reported as valid', () => {
  const image = createKnowledgeImageV5({
    objects: [
      { kind: 'chunk', bytes: new TextEncoder().encode('Refund'), meta: {} },
    ],
  });
  const run = createKnowledgeRunV1({
    agentId: 'agent',
    imageStateRoot: `sha256-${'a'.repeat(64)}`,
    input: {},
    createdAt: 1,
  });
  for (const inspect of [
    inspectKnowledgeRuntimeV5,
    inspectKnowledgeStudioManagementV5,
  ]) {
    // The run is about another image.
    assert.throws(() => inspect({ image, run }), /run image root mismatch/);
    for (const [name, value] of [
      ['runs', [run]],
      ['replay', { version: 1, entries: 'damaged' }],
      ['history', undefined],
    ])
      assert.throws(() => inspect({ image, [name]: value }), {
        message: `Malformed V5 runtime diagnostics input. Unknown field "${name}". Known fields: image, queryIndex, queryHistory, run, replayState.`,
      });
    // A known field that is undefined means that there is none.
    inspect({ image, run: undefined, replayState: undefined });
  }
  const hostile = new Proxy(
    { image },
    {
      ownKeys() {
        throw new RangeError('trap');
      },
    }
  );
  assert.throws(() => inspectKnowledgeRuntimeV5(hostile), {
    message: 'Malformed V5 runtime diagnostics input.',
  });
});
