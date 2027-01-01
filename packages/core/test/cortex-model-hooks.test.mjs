import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { askCortex, createCortexSession } from '../dist/cortex/index.js';

const text = 'Refunds are possible within 30 days.';
const { bytes: image } = createKnowledgeImageV5({
  objects: [{ kind: 'chunk', bytes: new TextEncoder().encode(text), meta: {} }],
});
const synthesizeAnswer = async ({ evidence }) => ({
  text: 'Within 30 days.',
  citations: [{ evidenceId: evidence[0].id }],
});

async function status(model) {
  const session = await createCortexSession({ image, model });
  return (await askCortex(session, { question: 'refunds' })).answer.status;
}

test('createCortexSession refuses a model that Cortex would never call', async () => {
  class Adapter {
    synthesize() {}
  }
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  const names =
    'Model must be an object with at least one of these functions: ' +
    'planQuestion, selectEvidence, refineQuery, synthesizeAnswer.';
  for (const [model, path, message] of [
    [{ synthesiseAnswer: synthesizeAnswer }, 'model', names],
    [new Adapter(), 'model', names],
    [synthesizeAnswer, 'model', names],
    ['gpt-5', 'model', names],
    [
      { synthesizeAnswer: 'x' },
      'model.synthesizeAnswer',
      'synthesizeAnswer must be a function.',
    ],
    [
      { synthesizeAnswer, selectEvidence: {} },
      'model.selectEvidence',
      'selectEvidence must be a function.',
    ],
    [revoked.proxy, 'model', 'Model could not be read.'],
  ])
    await assert.rejects(createCortexSession({ image, model }), {
      name: 'CortexError',
      code: 'CORTEX_POLICY_INVALID',
      path,
      message,
    });
});

test('createCortexSession still takes every model that has a hook, and none', async () => {
  class Base {
    async synthesizeAnswer(input) {
      return synthesizeAnswer(input);
    }
  }
  class Adapter extends Base {
    client = {};
  }
  for (const model of [
    { synthesizeAnswer },
    { synthesizeAnswer, name: 'host', planQuestion: null },
    { synthesizeAnswer, selectEvidence: false, refineQuery: undefined },
    Object.assign(Object.create(null), { synthesizeAnswer }),
    Object.assign(() => {}, { synthesizeAnswer }),
    new Proxy({ synthesizeAnswer }, {}),
    new Adapter(),
  ])
    assert.equal(await status(model), 'ANSWERED');
  for (const model of [undefined, null, false, {}, { synthesizeAnswer: false }])
    assert.equal(await status(model), 'INSUFFICIENT_EVIDENCE');
});
