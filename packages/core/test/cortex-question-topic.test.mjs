import assert from 'node:assert/strict';
import test from 'node:test';
import {
  askCortex,
  createCortexSession,
  runCortexRetrievalRound,
  verifyCortexAnswer,
} from '../dist/cortex/index.js';
import { buildPack, createKnowledgeImageV5 } from '../dist/index.js';

const pages = {
  gift: 'Gift cards are valid for two years.',
  refund: 'Refunds of gift cards take 14 days.',
  chat: 'Can you tell us about a problem? Tell me in the chat how you use the app.',
};
const v5 = (texts) =>
  createKnowledgeImageV5({
    objects: Object.entries(texts).map(([source, text]) => ({
      kind: 'chunk',
      bytes: new TextEncoder().encode(text),
      meta: { source },
    })),
  }).bytes;
const v4 = (texts) =>
  buildPack(Object.entries(texts).map(([id, text]) => ({ id, text })));

async function find(image, question, session = {}) {
  const trace = await askCortex(
    await createCortexSession({ image, ...session }),
    { question, mode: 'find_relevant' }
  );
  assert.equal(trace.question, question);
  if (!session.retriever) {
    const verified = await verifyCortexAnswer({
      image,
      question,
      result: trace,
    });
    assert.equal(verified.ok, true, verified.message);
  }
  return {
    query: trace.rounds[0].query,
    sources: trace.selectedEvidence.map((item) => item.source),
  };
}

test('a V5 image answers a question by its topic', async () => {
  const image = v5(pages);
  for (const [question, sources] of [
    ['gift cards', ['gift', 'refund']],
    ['What is a gift card?', ['gift', 'refund']],
    ['Can you tell me about gift cards?', ['gift', 'refund']],
    ['Are gift cards valid?', ['gift']],
  ]) {
    const found = await find(image, question);
    assert.deepEqual(found.sources.sort(), sources, question);
  }
  const { query } = await find(image, 'What is a gift card?');
  assert.equal(query, 'gift card');
});

test('a V5 answer keeps the chunk that has the whole question', async () => {
  const chunks = { answer: 'How do refunds work? They take 14 days.' };
  for (let product = 1; product <= 40; product += 1) {
    chunks[product] = `Refunds for product ${product} work alike.`;
  }
  const image = v5(chunks);
  for (const policy of [{}, { maxCandidatesPerRound: 3 }]) {
    const { query, sources } = await find(image, 'How do refunds work?', {
      policy,
    });
    assert.deepEqual(sources, ['answer']);
    assert.equal(query, 'How do refunds work');
  }
  // No chunk has all words of this one.
  const other = await find(image, 'Where do refunds work?');
  assert.equal(other.query, 'refunds work');
  assert.equal(other.sources.length, 12);
});

test('a V4 pack ranks by the topic of a question', async () => {
  const image = await v4(pages);
  const { query, sources } = await find(
    image,
    'Can you tell me about gift cards?'
  );
  assert.deepEqual(sources, ['gift', 'refund']);
  assert.equal(query, 'gift cards?');
});

test('V5 rounds do not search for the punctuation of a question', async () => {
  const image = v5({
    may: 'A customer may cancel within 30 days.',
    yes: 'Can a customer cancel? Yes.',
    install: 'Install node.js first.',
    node: 'A node runs js.',
  });
  for (const question of [
    'customer cancel',
    'customer cancel?',
    'customer, cancel.',
    '\u201ccustomer\u201d (cancel)',
    'customer cancel\uff1f',
  ]) {
    const { sources } = await find(image, question);
    assert.deepEqual(sources.sort(), ['may', 'yes'], question);
  }
  // Marks inside a word still count.
  assert.deepEqual((await find(image, 'node.js?')).sources, ['install']);

  const session = await createCortexSession({ image });
  const round = await runCortexRetrievalRound(session, {
    query: 'can a customer cancel?',
  });
  assert.equal(round.query, 'can a customer cancel');
  assert.equal(round.lexicalHitIds.length, 2);
});

test('a host retriever and a model get the whole question', async () => {
  const question = 'Can you tell me about gift cards?';
  const queries = [];
  const retriever = ({ query }) => {
    queries.push(query);
    return { hits: [] };
  };
  await find(v5(pages), question, { retriever });
  assert.deepEqual(queries, [question]);

  const asked = [];
  const planQuestion = (input) => {
    asked.push(input.question);
    return { subquestions: [question] };
  };
  const session = await createCortexSession({
    image: v5(pages),
    model: { planQuestion },
  });
  await askCortex(session, { question });
  assert.deepEqual(asked, [question]);
});

test('the questions that a model plans are searched by their topic', async () => {
  const model = {
    planQuestion: () => ({
      subquestions: ['When are the gift cards valid?', 'Where is the chat?'],
    }),
    refineQuery: () => ({ query: 'What are refunds?' }),
  };
  for (const image of [v5(pages), await v4(pages)]) {
    const session = await createCortexSession({ image, model });
    const trace = await askCortex(session, { question: 'Tell me about both.' });
    const sourceOf = new Map(
      trace.selectedEvidence.map(({ id, source }) => [id, source])
    );
    assert.deepEqual(
      trace.rounds.map((round) => sourceOf.get(round.selectedIds[0])),
      ['gift', 'refund', 'chat']
    );
    const verified = await verifyCortexAnswer({
      image,
      question: trace.question,
      result: trace,
    });
    assert.equal(verified.ok, true, verified.message);
  }
});
