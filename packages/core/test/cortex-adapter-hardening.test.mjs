import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack } from '../dist/index.js';
import {
  askCortex,
  CortexError,
  createCortexSession,
  verifyCortexAnswer,
} from '../dist/cortex/index.js';

async function makePack() {
  return buildPack([
    { id: 'alpha', text: 'Alpha valve pressure test passed on Monday.' },
    { id: 'beta', text: 'Beta pump seal test failed on Tuesday.' },
  ]);
}

test('validateSynthesis reads text, claims, citations, and gaps once to block getter TOCTOU length and citation bypasses', async () => {
  const image = await makePack();

  // Hostile getter tries to return '' during length/citation checks and an oversized uncited answer on return.
  let textReads = 0;
  const session = await createCortexSession({
    image,
    model: {
      synthesizeAnswer({ evidence }) {
        const out = { claims: [], citations: [{ evidenceId: evidence[0].id }] };
        Object.defineProperty(out, 'text', {
          enumerable: true,
          get() {
            textReads += 1;
            return textReads === 1 ? 'Grounded answer.' : 'X'.repeat(10_000);
          },
        });
        return out;
      },
    },
  });
  const trace = await askCortex(session, {
    question: 'valve pressure test',
    mode: 'evidence_answer',
  });
  assert.equal(textReads, 1);
  assert.equal(trace.answer.text, 'Grounded answer.');

  // Getter returning '' on first read with no citations cannot swap to uncited text on later reads.
  let uncitedReads = 0;
  const uncitedSession = await createCortexSession({
    image,
    model: {
      synthesizeAnswer() {
        const out = { claims: [], citations: [] };
        Object.defineProperty(out, 'text', {
          enumerable: true,
          get() {
            uncitedReads += 1;
            return uncitedReads === 1 ? '' : 'Uncited hallucinated answer';
          },
        });
        return out;
      },
    },
  });
  const uncitedTrace = await askCortex(uncitedSession, {
    question: 'valve pressure test',
    mode: 'evidence_answer',
  });
  assert.equal(uncitedReads, 1);
  assert.equal(uncitedTrace.answer.text, '');
});

test('Cortex adapter validators reject sparse arrays, non-array optional lists, inherited fields, and exotic objects as CORTEX_MODEL_UNBOUND', async () => {
  const image = await makePack();

  // Sparse subquestions array must fail closed instead of leaving empty holes.
  const sparseSubquestions = [];
  sparseSubquestions[1] = 'valve pressure';
  const sparsePlanSession = await createCortexSession({
    image,
    model: {
      planQuestion() {
        return { subquestions: sparseSubquestions };
      },
    },
  });
  await assert.rejects(
    () =>
      askCortex(sparsePlanSession, {
        question: 'valve pressure test',
        mode: 'evidence_answer',
      }),
    (err) => err instanceof CortexError && err.code === 'CORTEX_MODEL_UNBOUND'
  );

  // Sparse claim.evidenceIds must fail closed instead of propagating sparse holes.
  const sparseEvidenceIds = [];
  const sparseClaimSession = await createCortexSession({
    image,
    model: {
      synthesizeAnswer({ evidence }) {
        sparseEvidenceIds[1] = evidence[0].id;
        return {
          text: 'Valve passed.',
          claims: [{ text: 'Valve passed.', evidenceIds: sparseEvidenceIds }],
          citations: [{ evidenceId: evidence[0].id }],
        };
      },
    },
  });
  await assert.rejects(
    () =>
      askCortex(sparseClaimSession, {
        question: 'valve pressure test',
        mode: 'evidence_answer',
      }),
    (err) => err instanceof CortexError && err.code === 'CORTEX_MODEL_UNBOUND'
  );

  // Non-array rejected / claims / citations / gaps must fail with CORTEX_MODEL_UNBOUND (not raw TypeError).
  const badRejectedSession = await createCortexSession({
    image,
    model: {
      selectEvidence({ hits }) {
        return {
          selectedIds: [hits[0].id],
          reason: 'ok',
          rejected: 'not-an-array',
        };
      },
    },
  });
  await assert.rejects(
    () =>
      askCortex(badRejectedSession, {
        question: 'valve pressure test',
        mode: 'evidence_answer',
      }),
    (err) => err instanceof CortexError && err.code === 'CORTEX_MODEL_UNBOUND'
  );

  const badClaimsSession = await createCortexSession({
    image,
    model: {
      synthesizeAnswer({ evidence }) {
        return {
          text: 'ok',
          claims: 42,
          citations: [{ evidenceId: evidence[0].id }],
        };
      },
    },
  });
  await assert.rejects(
    () =>
      askCortex(badClaimsSession, {
        question: 'valve pressure test',
        mode: 'evidence_answer',
      }),
    (err) => err instanceof CortexError && err.code === 'CORTEX_MODEL_UNBOUND'
  );

  // Inherited prototype fields and exotic built-ins must fail closed with CORTEX_MODEL_UNBOUND.
  const inheritedSynthSession = await createCortexSession({
    image,
    model: {
      synthesizeAnswer({ evidence }) {
        return Object.create({
          text: 'from proto',
          citations: [{ evidenceId: evidence[0].id }],
        });
      },
    },
  });
  await assert.rejects(
    () =>
      askCortex(inheritedSynthSession, {
        question: 'valve pressure test',
        mode: 'evidence_answer',
      }),
    (err) => err instanceof CortexError && err.code === 'CORTEX_MODEL_UNBOUND'
  );

  const exoticSelectionSession = await createCortexSession({
    image,
    model: {
      selectEvidence({ hits }) {
        const strippedMap = Object.setPrototypeOf(new Map(), null);
        strippedMap.selectedIds = [hits[0].id];
        strippedMap.reason = 'ok';
        return strippedMap;
      },
    },
  });
  await assert.rejects(
    () =>
      askCortex(exoticSelectionSession, {
        question: 'valve pressure test',
        mode: 'evidence_answer',
      }),
    (err) => err instanceof CortexError && err.code === 'CORTEX_MODEL_UNBOUND'
  );

  const strippedErrorSession = await createCortexSession({
    image,
    model: {
      synthesizeAnswer({ evidence }) {
        const strippedError = Object.setPrototypeOf(new Error('x'), null);
        strippedError.text = 'from error';
        strippedError.citations = [{ evidenceId: evidence[0].id }];
        return strippedError;
      },
    },
  });
  await assert.rejects(
    () =>
      askCortex(strippedErrorSession, {
        question: 'valve pressure test',
        mode: 'evidence_answer',
      }),
    (err) => err instanceof CortexError && err.code === 'CORTEX_MODEL_UNBOUND'
  );
});

test('validateSelection reads reason and rejected entries once', async () => {
  const image = await makePack();
  let reasonReads = 0;
  let rejectedIdReads = 0;
  const session = await createCortexSession({
    image,
    model: {
      selectEvidence({ hits }) {
        const rejectedItem = { reason: 'less relevant' };
        Object.defineProperty(rejectedItem, 'id', {
          enumerable: true,
          get() {
            rejectedIdReads += 1;
            return rejectedIdReads === 1 ? hits[1].id : 'forged-id';
          },
        });
        const out = {
          selectedIds: [hits[0].id],
          rejected: hits.length > 1 ? [rejectedItem] : [],
        };
        Object.defineProperty(out, 'reason', {
          enumerable: true,
          get() {
            reasonReads += 1;
            return reasonReads === 1 ? 'single-read reason' : 12345;
          },
        });
        return out;
      },
      synthesizeAnswer({ evidence }) {
        return {
          text: 'Selected valve evidence.',
          claims: [],
          citations: [{ evidenceId: evidence[0].id }],
        };
      },
    },
  });
  const trace = await askCortex(session, {
    question: 'valve pump test',
    mode: 'evidence_answer',
  });
  assert.equal(reasonReads, 1);
  assert.equal(trace.rounds[0].reason, 'single-read reason');
  if (trace.rounds[0].rejected.length > 0) {
    assert.equal(rejectedIdReads, 1);
  }
});

test('a null list in a JSON model answer counts as left out', async () => {
  const image = await makePack();
  // The hooks parse what a language model wrote, as a host adapter does.
  const ask = async (policy, selection, answer) => {
    const session = await createCortexSession({
      image,
      policy,
      model: {
        selectEvidence: ({ hits }) =>
          JSON.parse(
            JSON.stringify({
              selectedIds: [hits[0].id],
              reason: 'best match',
              ...selection,
            })
          ),
        synthesizeAnswer: ({ evidence }) =>
          JSON.parse(JSON.stringify(answer(evidence))),
      },
    });
    const trace = await askCortex(session, {
      question: 'valve pressure test',
      mode: 'evidence_answer',
    });
    const verified = await verifyCortexAnswer({
      image,
      question: trace.question,
      result: trace,
    });
    assert.equal(verified.ok, true);
    return trace;
  };
  const cited = (lists) => (evidence) => ({
    text: 'The alpha valve passed.',
    citations: [{ evidenceId: evidence[0].id }],
    ...lists,
  });

  const withNull = await ask(
    {},
    { rejected: null },
    cited({ claims: null, gaps: null })
  );
  assert.equal(withNull.answer.text, 'The alpha valve passed.');
  assert.deepEqual(withNull, await ask({}, {}, cited({})));

  const uncited = (lists) => () => ({ text: 'No source needed.', ...lists });
  assert.deepEqual(
    await ask({ requireCitations: false }, {}, uncited({ citations: null })),
    await ask({ requireCitations: false }, {}, uncited({}))
  );

  // A null list is still an empty one: it does not satisfy requireCitations.
  await assert.rejects(
    ask({}, {}, uncited({ citations: null })),
    (err) => err instanceof CortexError && err.code === 'CORTEX_MODEL_UNBOUND'
  );
});
