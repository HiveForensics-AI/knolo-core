import assert from 'node:assert/strict';
import test from 'node:test';

import {
  askCortex,
  createCortexSession,
  verifyCortexAnswer,
} from '../dist/cortex/index.js';
import { sealCortexTrace } from '../dist/cortex/roots.js';
import { buildPack, createKnowledgeImageV5 } from '../dist/index.js';

const filler = 'This line is about something else entirely.\n'.repeat(40);
const answer = 'The relief valve needs an inspection every 90 days.';
const longText = `Plant handbook\n\n${filler}${answer}\n${filler}`;
const question = 'relief valve inspection';

function imageOf(...texts) {
  return createKnowledgeImageV5({
    actor: 'excerpt-test',
    policy: { version: 1, default: 'allow', rules: [] },
    objects: texts.map((text, index) => ({
      kind: 'chunk',
      bytes: new TextEncoder().encode(text),
      meta: { source: `doc-${index}.md` },
    })),
  }).bytes;
}

async function ask(image, text = question, options = {}) {
  const session = await createCortexSession({ image, ...options });
  const trace = await askCortex(session, {
    question: text,
    mode: options.mode ?? 'find_relevant',
  });
  return trace;
}

test('Cortex evidence shows the matching lines of a V5 object', async () => {
  const image = imageOf(longText);
  const trace = await ask(image);
  const { excerpt } = trace.selectedEvidence[0];
  assert.ok(excerpt.startsWith(answer), excerpt.slice(0, 80));
  assert.equal(excerpt.length, 500);
  assert.ok(longText.includes(excerpt));
  const verified = await verifyCortexAnswer({ image, question, result: trace });
  assert.equal(verified.ok, true, verified.message);
});

test('Cortex evidence shows the matching lines of a V4 block', async () => {
  const image = await buildPack([{ id: 'handbook', text: longText }]);
  const trace = await ask(image);
  assert.ok(
    trace.selectedEvidence.some((item) => item.excerpt.includes(answer)),
    trace.selectedEvidence[0].excerpt.slice(0, 80)
  );
  const verified = await verifyCortexAnswer({ image, question, result: trace });
  assert.equal(verified.ok, true, verified.message);
});

test('the host model reads the matching lines', async () => {
  const seen = [];
  await ask(imageOf(longText), question, {
    mode: 'evidence_answer',
    model: {
      selectEvidence: async ({ hits }) => {
        seen.push(hits[0].excerpt);
        return { selectedIds: [hits[0].id], rejected: [], reason: 'match' };
      },
      synthesizeAnswer: async ({ evidence }) => {
        seen.push(evidence[0].excerpt);
        return { text: answer, citations: [{ evidenceId: evidence[0].id }] };
      },
    },
  });
  assert.equal(seen.length, 2);
  for (const excerpt of seen) assert.ok(excerpt.startsWith(answer), excerpt);
});

test('a host retriever gets matching excerpts too', async () => {
  const image = imageOf(longText);
  const lookup = await ask(image);
  const id = lookup.selectedEvidence[0].id;
  const retriever = async () => ({ hits: [{ id, score: 1 }] });
  const trace = await ask(image, question, { retriever });
  assert.ok(trace.selectedEvidence[0].excerpt.startsWith(answer));
  const verified = await verifyCortexAnswer({
    image,
    question,
    result: trace,
    retriever,
  });
  assert.equal(verified.ok, true, verified.message);
});

test('common words do not pull the excerpt away from the topic', async () => {
  const common = 'How do I do it? How often do I do it? How do I?\n';
  const text = `Plant handbook\n\n${filler}${common}${filler}${answer}\n`;
  const image = imageOf(text);
  const lookup = await ask(image);
  const retriever = async () => ({
    hits: [{ id: lookup.selectedEvidence[0].id, score: 1 }],
  });
  const trace = await ask(image, 'How often do I do a valve inspection?', {
    retriever,
  });
  assert.match(trace.selectedEvidence[0].excerpt, /relief valve/);
});

test('an excerpt stays at the start when the start matches as well', async () => {
  const text = `${answer}\n${filler}${answer}\n${filler}`;
  const trace = await ask(imageOf(text));
  assert.equal(trace.selectedEvidence[0].excerpt, text.slice(0, 500));
});

test('a trace that quotes the start of the object still verifies', async () => {
  const image = imageOf(longText);
  const trace = structuredClone(await ask(image));
  const stored = (excerpt) => {
    const { receipt: _receipt, ...body } = structuredClone(trace);
    body.selectedEvidence[0].excerpt = excerpt;
    return sealCortexTrace(body);
  };
  const old = stored(longText.slice(0, 500));
  assert.equal(
    (await verifyCortexAnswer({ image, question, result: old })).ok,
    true
  );
  const other = stored(longText.slice(50, 550));
  const refused = await verifyCortexAnswer({ image, question, result: other });
  assert.equal(refused.ok, false);
  assert.equal(refused.code, 'CORTEX_EVIDENCE_UNBOUND');
});
