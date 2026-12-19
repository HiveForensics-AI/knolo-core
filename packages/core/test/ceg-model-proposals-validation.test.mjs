import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { openEvidenceCatalog, validateModelProposals } from '../dist/experimental/kar/authoring/index.js';

function makeCatalog() {
  const image = createKnowledgeImageV5({
    actor: 'test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Termination notice requires 30 days.'),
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
