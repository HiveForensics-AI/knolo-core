import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  openEvidenceCatalog,
  validateModelProposals,
} from '../dist/experimental/kar/authoring/index.js';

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

test('validateModelProposals without catalog rejects negative and inverted spans', () => {
  const invalidSpans = [
    { start: -1, end: 5 },
    { start: -5, end: -1 },
    { start: 10, end: 2 },
  ];

  for (const span of invalidSpans) {
    const conceptResult = validateModelProposals({
      output: baseOutput({
        concepts: [{ name: 'notice', evidenceId: 'ev-1', span }],
      }),
    });
    assert.equal(conceptResult.ok, false);
    assert.equal(
      conceptResult.diagnostics[0].code,
      'CEG_PRODUCER_OUTPUT_INVALID'
    );
    assert.equal(conceptResult.diagnostics[0].path, 'concepts[0]');

    const relationResult = validateModelProposals({
      output: baseOutput({
        relations: [
          { from: 'a', type: 'permits', to: 'b', evidenceId: 'ev-1', span },
        ],
      }),
    });
    assert.equal(relationResult.ok, false);
    assert.equal(
      relationResult.diagnostics[0].code,
      'CEG_PRODUCER_OUTPUT_INVALID'
    );
    assert.equal(relationResult.diagnostics[0].path, 'relations[0]');

    const bindingResult = validateModelProposals({
      output: baseOutput({
        bindings: [
          { concept: 'notice', evidenceId: 'ev-1', requirements: ['r1'], span },
        ],
      }),
    });
    assert.equal(bindingResult.ok, false);
    assert.equal(
      bindingResult.diagnostics[0].code,
      'CEG_PRODUCER_OUTPUT_INVALID'
    );
    assert.equal(bindingResult.diagnostics[0].path, 'bindings[0]');
  }
});

test('validateModelProposals without catalog rejects span and quote length mismatches', () => {
  const mismatch = validateModelProposals({
    output: baseOutput({
      concepts: [
        {
          name: 'notice',
          evidenceId: 'ev-1',
          span: { start: 0, end: 5 },
          quote: 'ab',
        },
      ],
    }),
  });
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.diagnostics[0].code, 'CEG_PRODUCER_OUTPUT_INVALID');
  assert.equal(mismatch.diagnostics[0].path, 'concepts[0]');
});

test('validateModelProposals without catalog accepts valid spans and normalizes -0 offsets', () => {
  const valid = validateModelProposals({
    output: baseOutput({
      concepts: [
        {
          name: 'notice',
          evidenceId: 'ev-1',
          span: { start: 0, end: 11 },
          quote: 'Termination',
        },
        {
          name: 'empty',
          evidenceId: 'ev-1',
          span: { start: -0, end: -0 },
          quote: '',
        },
      ],
    }),
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.run.observations.length, 2);
  for (const obs of valid.run.observations) {
    assert.equal(Object.is(obs.span?.start, -0), false);
    assert.equal(Object.is(obs.span?.end, -0), false);
  }
});

test('validateModelProposals with catalog rejects negative, inverted, and out-of-bounds spans', () => {
  const catalog = makeCatalog();
  const evidenceId = catalog.objects[0].id;

  for (const span of [
    { start: -1, end: 5 },
    { start: 10, end: 2 },
    { start: 0, end: 999 },
  ]) {
    const res = validateModelProposals({
      catalog,
      output: baseOutput({
        concepts: [{ name: 'notice', evidenceId, span }],
      }),
    });
    assert.equal(res.ok, false);
    assert.equal(res.diagnostics[0].code, 'CEG_PRODUCER_OUTPUT_INVALID');
  }

  const valid = validateModelProposals({
    catalog,
    output: baseOutput({
      concepts: [
        {
          name: 'notice',
          evidenceId,
          span: { start: 0, end: 11 },
          quote: 'Termination',
        },
      ],
    }),
  });
  assert.equal(valid.ok, true);
});
