import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkpointKnowledgeRunV1,
  completeKnowledgeRunV1,
  createKnowledgeImageV5,
  createKnowledgeRunV1,
  deserializeKnowledgeRunV1,
  failKnowledgeRunV1,
  serializeKnowledgeRunV1,
  startKnowledgeRunV1,
  verifyKnowledgeRunV1,
} from '../dist/index.js';

function makePausedRun() {
  const image = createKnowledgeImageV5({
    objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('paused-complete'), meta: {} }],
  });
  const pending = createKnowledgeRunV1({
    agentId: 'worker-agent',
    imageStateRoot: image.stateRoot,
    input: { task: 'finish-from-paused' },
    createdAt: 100,
  });
  const started = startKnowledgeRunV1(pending, 101);
  return checkpointKnowledgeRunV1(started, { step: 2 }, 110);
}

test('completeKnowledgeRunV1 permits direct paused -> completed transition matching verifyKnowledgeRunV1', () => {
  const paused = makePausedRun();
  const completed = completeKnowledgeRunV1(paused, { answer: 'done' }, 120);

  verifyKnowledgeRunV1(completed);
  assert.equal(completed.status, 'completed');
  assert.equal(completed.sequence, 3);
  assert.equal(completed.updatedAt, 120);
  assert.deepEqual(completed.checkpoint, paused.checkpoint);
  assert.equal(completed.events.at(-1).kind, 'run.completed');
  assert.deepEqual(completed.events.at(-1).payload, { answer: 'done' });
  assert.deepEqual(deserializeKnowledgeRunV1(serializeKnowledgeRunV1(completed)), completed);

  assert.throws(() => completeKnowledgeRunV1(completed, {}, 125), /Invalid V5 run transition/i);
  assert.throws(() => failKnowledgeRunV1(completed, 'late', 125), /Invalid V5 run transition/i);
  assert.throws(() => checkpointKnowledgeRunV1(paused, { step: 3 }, 115), /Invalid V5 run transition/i);
  assert.throws(() => startKnowledgeRunV1(paused, 115), /Invalid V5 run transition/i);
});
