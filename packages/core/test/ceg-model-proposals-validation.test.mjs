import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { applyProducerDecisions, openEvidenceCatalog, validateModelProposals } from '../dist/experimental/kar/authoring/index.js';

function makeCatalog(text = 'Termination notice requires 30 days.') {
  const image = createKnowledgeImageV5({
    actor: 'test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(text),
        meta: { source: 'clause.md' },
      },
    ],
  });
  const opened = openEvidenceCatalog(image.bytes);
  assert.equal(opened.ok, true);
  return opened.catalog;
}

function baseOutput(overrides = {}) {
  return {
    format: 'ceg-model-proposals-1',
    model: { id: 'test-model', version: '1' },
    concepts: [],
    relations: [],
    bindings: [],
    ...overrides,
  };
}

test('validateModelProposals rejects malformed span, non-string quote, and forged quoteDigest without quote', () => {
  const catalog = makeCatalog();
  const evidenceId = catalog.objects[0].id;

  const badSpan = validateModelProposals({
    catalog,
    output: baseOutput({
      concepts: [{ name: 'notice', evidenceId, span: { start: 0.5, end: 5 }, quote: 'Termination' }],
    }),
  });
  assert.equal(badSpan.ok, false);

  const badQuote = validateModelProposals({
    catalog,
    output: baseOutput({
      concepts: [{ name: 'notice', evidenceId, quote: 123 }],
    }),
  });
  assert.equal(badQuote.ok, false);

  const forgedDigest = validateModelProposals({
    catalog,
    output: baseOutput({
      concepts: [{ name: 'notice', evidenceId, span: { start: 0, end: 11 }, quoteDigest: 'sha256-0000' }],
    }),
  });
  assert.equal(forgedDigest.ok, false);
});

test('validateModelProposals rejects reserved object keys and inherited proposal fields', () => {
  const catalog = makeCatalog();
  const evidenceId = catalog.objects[0].id;

  const protoConcept = validateModelProposals({
    catalog,
    output: baseOutput({
      concepts: [{ name: '__proto__', evidenceId, quote: 'Termination' }],
    }),
  });
  assert.equal(protoConcept.ok, false);

  const inheritedConcept = Object.create({ name: 'notice', evidenceId });
  const fromProto = validateModelProposals({
    catalog,
    output: baseOutput({ concepts: [inheritedConcept] }),
  });
  assert.equal(fromProto.ok, false);

  const sparseReqs = new Array(2);
  sparseReqs[1] = 'r1';
  const sparseBinding = validateModelProposals({
    catalog,
    output: baseOutput({
      bindings: [{ concept: 'notice', evidenceId, requirements: sparseReqs, quote: 'Termination' }],
    }),
  });
  assert.equal(sparseBinding.ok, false);

  const valid = validateModelProposals({
    catalog,
    output: baseOutput({
      concepts: [{ name: 'notice', evidenceId, span: { start: 0, end: 11 }, quote: 'Termination' }],
    }),
  });
  assert.equal(valid.ok, true);
});

test('a span-only proposal records the span excerpt and its digest', () => {
  const catalog = makeCatalog();
  const evidenceId = catalog.objects[0].id;
  const result = validateModelProposals({
    catalog,
    output: baseOutput({
      concepts: [{ name: 'notice', evidenceId, span: { start: 0, end: 11 } }],
    }),
  });
  assert.equal(result.ok, true);
  const observation = result.run.observations[0];
  assert.equal(observation.excerpt, 'Termination');
  assert.deepEqual(observation.span, { start: 0, end: 11 });
});

function bindingWithAuthority(text, authority, extra = { quote: text }) {
  const catalog = makeCatalog(text);
  const evidenceId = catalog.objects[0].id;
  const ran = validateModelProposals({
    catalog,
    output: baseOutput({
      bindings: [{ concept: 'notice', evidenceId, requirements: ['r1'], authority, ...extra }],
    }),
  });
  assert.equal(ran.ok, true, JSON.stringify(ran.diagnostics));
  const decisions = [{ id: ran.run.proposals[0].id, state: 'ACCEPTED' }];
  const applied = applyProducerDecisions(ran.run, { format: 'ceg-decisions-1', decisions });
  assert.equal(applied.ok, true, JSON.stringify(applied.diagnostics));
  return { authority: applied.source.bindings[0].authority, warnings: ran.run.diagnostics.map((item) => item.code) };
}

test('validateModelProposals copies the authority that the quote states', () => {
  for (const [text, authority] of [
    ['This clause has authority 80.', 80],
    ['Authority 0, valid from 2026-01-01', 0],
    ['Authority\r\n80\r\n', 80],
    ['이 조항의 권한은 80이다.', 80],
    ['Authority-80 clause', 80],
    ['Authority - 80', 80],
  ]) {
    assert.deepEqual(bindingWithAuthority(text, authority), { authority, warnings: [] }, text);
  }
  const text = 'This clause has authority 80.';
  const span = { start: 0, end: text.length };
  assert.deepEqual(bindingWithAuthority(text, 80, { span }), { authority: 80, warnings: [] });
});

test('validateModelProposals warns when the quote does not state the authority', () => {
  for (const [text, authority] of [
    ['This clause has authority 80.', 99],
    ['This clause has authority 80.', 8],
    ['This clause has authority 80.', '80'],
    ['This clause has authority 80.5', 80],
    ['This clause has authority 80.5', 80.5],
    ['Valid from 2026-01-01', 2026],
    ['Valid from 12/31/2026', 12],
    ['Valid from 12/31/2026', 2026],
    ['Authority 0, valid from 2026-01-01', -0],
    ['Authority -0', -0],
    ['Authority -5', -5],
    ['Authority -5', 5],
    ['Authority: \u22125', 5],
  ]) {
    assert.deepEqual(
      bindingWithAuthority(text, authority),
      { authority: undefined, warnings: ['CEG_PRODUCER_AUTHORITY_UNGROUNDED'] },
      `${text} / ${authority}`,
    );
  }
});

test('validateModelProposals reads the authority once', () => {
  let reads = 0;
  const extra = {
    quote: 'This clause has authority 80.',
    get authority() {
      reads += 1;
      return reads === 1 ? 80 : 99;
    },
  };
  const evidence = makeCatalog(extra.quote);
  const binding = Object.assign(Object.create(null, Object.getOwnPropertyDescriptors(extra)), {
    concept: 'notice',
    evidenceId: evidence.objects[0].id,
    requirements: ['r1'],
  });
  const ran = validateModelProposals({ catalog: evidence, output: baseOutput({ bindings: [binding] }) });
  assert.equal(ran.ok, true);
  assert.equal(ran.run.proposals[0].fragment.bindings[0].authority, 80);
  assert.equal(reads, 1);
});
