import assert from 'node:assert/strict';
import test from 'node:test';
import { validateModelProposals } from '../dist/experimental/kar/authoring/index.js';
import { textDigestOf } from '../dist/experimental/kar/authoring/proposals.js';

function makeCatalog(objects) {
  return {
    objects,
    stateRoot: 'state-root-1',
    objectRoot: 'object-root-1',
    commitDigest: 'commit-digest-1',
    knowledgeRoot: 'knowledge-root-1',
  };
}

function baseOutput(overrides = {}) {
  return {
    format: 'ceg-model-proposals-1',
    model: { id: 'test-model', version: '1.0' },
    concepts: [],
    relations: [],
    bindings: [],
    ...overrides,
  };
}

test('validateModelProposals grounds concepts, relations, and bindings via indexed catalog', () => {
  const textA = 'Notice requires 30 days effective 2025-01-15 until 2026-12-31 by board policy.';
  const textB = 'Approval permits release when notice is complete.';
  const catalog = makeCatalog([
    { id: 'ev-a', kind: 'chunk', meta: {}, text: textA },
    { id: 'ev-b', kind: 'chunk', meta: {}, text: textB },
  ]);

  const spanA = { start: 0, end: textA.length };
  const spanB = { start: 0, end: 24 };
  const quoteB = textB.slice(spanB.start, spanB.end);

  const result = validateModelProposals({
    catalog,
    output: baseOutput({
      concepts: [
        {
          name: 'notice',
          evidenceId: 'ev-a',
          span: spanA,
          quoteDigest: textDigestOf(textA),
        },
      ],
      relations: [
        {
          from: 'approval',
          type: 'permits',
          to: 'release',
          evidenceId: 'ev-b',
          span: spanB,
          quote: quoteB,
          confidence: 0.9,
        },
      ],
      bindings: [
        {
          concept: 'notice',
          evidenceId: 'ev-a',
          requirements: ['written-notice'],
          span: spanA,
          validFrom: '2025-01-15',
          validUntil: '2026-12-31',
          authority: 'unmentioned-authority',
        },
      ],
    }),
  });

  assert.equal(result.ok, true);
  assert.equal(result.run.proposals.length, 3);
  assert.equal(result.run.observations.length, 3);

  const bindingProposal = result.run.proposals.find(
    (p) => p.ruleId === 'model.binding.notice'
  );
  assert.ok(bindingProposal);
  assert.equal(bindingProposal.fragment.bindings[0].validFrom, '2025-01-15');
  assert.equal(bindingProposal.fragment.bindings[0].validUntil, '2026-12-31');

  const bindingObs = result.run.observations.find(
    (o) => o.id === bindingProposal.observationId
  );
  assert.equal(bindingObs.excerpt, textA);
  assert.equal(bindingObs.textDigest, textDigestOf(textA));

  assert.equal(result.run.diagnostics.length, 1);
  assert.equal(
    result.run.diagnostics[0].code,
    'CEG_PRODUCER_AUTHORITY_UNGROUNDED'
  );
  assert.equal(result.run.diagnostics[0].path, 'bindings[0].authority');
});

test('validateModelProposals reports CEG_EVIDENCE_NOT_FOUND for missing catalog ids', () => {
  const catalog = makeCatalog([
    { id: 'ev-present', kind: 'chunk', meta: {}, text: 'Present evidence text.' },
  ]);

  const result = validateModelProposals({
    catalog,
    output: baseOutput({
      concepts: [{ name: 'c1', evidenceId: 'ev-missing-1' }],
      relations: [
        { from: 'c1', type: 'permits', to: 'c2', evidenceId: 'ev-missing-2' },
      ],
      bindings: [
        { concept: 'c1', evidenceId: 'ev-missing-3', requirements: ['r1'] },
      ],
    }),
  });

  assert.equal(result.ok, false);
  assert.deepEqual(
    result.diagnostics.map((d) => ({ code: d.code, path: d.path })),
    [
      { code: 'CEG_EVIDENCE_NOT_FOUND', path: 'bindings[0]' },
      { code: 'CEG_EVIDENCE_NOT_FOUND', path: 'concepts[0]' },
      { code: 'CEG_EVIDENCE_NOT_FOUND', path: 'relations[0]' },
    ]
  );
});

test('validateModelProposals preserves first-match semantics on duplicate catalog object ids', () => {
  const firstText = 'First entry valid from 2025-03-01.';
  const secondText = 'Second duplicate entry valid from 2029-09-09.';
  const catalog = makeCatalog([
    { id: 'ev-dup', kind: 'chunk', meta: {}, text: firstText },
    { id: 'ev-dup', kind: 'chunk', meta: {}, text: secondText },
  ]);

  const matchedFirst = validateModelProposals({
    catalog,
    output: baseOutput({
      concepts: [
        {
          name: 'first_concept',
          evidenceId: 'ev-dup',
          span: { start: 0, end: firstText.length },
        },
      ],
      bindings: [
        {
          concept: 'first_concept',
          evidenceId: 'ev-dup',
          requirements: ['req-1'],
          span: { start: 0, end: firstText.length },
          validFrom: '2025-03-01',
        },
      ],
    }),
  });

  assert.equal(matchedFirst.ok, true);
  assert.equal(matchedFirst.run.diagnostics.length, 0);
  for (const obs of matchedFirst.run.observations) {
    assert.equal(obs.excerpt, firstText);
  }
  const binding = matchedFirst.run.proposals.find(
    (p) => p.ruleId === 'model.binding.first_concept'
  );
  assert.equal(binding.fragment.bindings[0].validFrom, '2025-03-01');

  const secondOnlyQuote = validateModelProposals({
    catalog,
    output: baseOutput({
      concepts: [
        {
          name: 'second_concept',
          evidenceId: 'ev-dup',
          quote: 'Second duplicate entry',
        },
      ],
    }),
  });

  assert.equal(secondOnlyQuote.ok, false);
  assert.equal(secondOnlyQuote.diagnostics[0].code, 'CEG_PRODUCER_UNGROUNDED');
  assert.equal(secondOnlyQuote.diagnostics[0].path, 'concepts[0]');
});

test('validateModelProposals works without a catalog', () => {
  const quote = 'Standalone quote 2025-05-01';
  const result = validateModelProposals({
    output: baseOutput({
      bindings: [
        {
          concept: 'standalone',
          evidenceId: 'ev-none',
          requirements: ['req'],
          span: { start: 0, end: quote.length },
          quote,
          quoteDigest: textDigestOf(quote),
          validFrom: '2025-05-01',
        },
      ],
    }),
  });

  assert.equal(result.ok, true);
  assert.equal(result.run.observations[0].excerpt, quote);
  assert.equal(
    result.run.proposals[0].fragment.bindings[0].validFrom,
    '2025-05-01'
  );
});
