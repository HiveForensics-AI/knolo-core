import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { openEvidenceCatalog } from '../dist/experimental/kar/authoring/catalog.js';
import { validateModelProposals } from '../dist/experimental/kar/authoring/model-proposals.js';

function makeCatalog() {
  const image = createKnowledgeImageV5({
    actor: 'model-proposals-b-test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(
          'Termination notice applies from 2026-01-15 with 30 days.'
        ),
        meta: { source: 'clause.md' },
      },
    ],
  });
  const opened = openEvidenceCatalog(image.bytes);
  assert.equal(opened.ok, true);
  return opened.catalog;
}

test('validateModelProposals snapshots model, quote, span, and binding dates once without TOCTOU', () => {
  const catalog = makeCatalog();
  const evidenceId = catalog.objects[0].id;

  let modelIdReads = 0;
  let quoteReads = 0;
  let spanReads = 0;
  let validFromReads = 0;

  const model = { version: '1' };
  Object.defineProperty(model, 'id', {
    enumerable: true,
    get() {
      modelIdReads += 1;
      return 'test-model';
    },
  });

  const bindingRow = {
    concept: 'notice',
    evidenceId,
    requirements: ['r1'],
  };
  Object.defineProperty(bindingRow, 'quote', {
    enumerable: true,
    get() {
      quoteReads += 1;
      return 'Termination notice applies from 2026-01-15';
    },
  });
  Object.defineProperty(bindingRow, 'span', {
    enumerable: true,
    get() {
      spanReads += 1;
      return { start: 0, end: 42 };
    },
  });
  Object.defineProperty(bindingRow, 'validFrom', {
    enumerable: true,
    get() {
      validFromReads += 1;
      return '2026-01-15';
    },
  });

  const res = validateModelProposals({
    catalog,
    output: {
      format: 'ceg-model-proposals-1',
      model,
      concepts: [],
      relations: [],
      bindings: [bindingRow],
    },
  });
  assert.equal(res.ok, true);
  assert.equal(modelIdReads, 1);
  assert.equal(quoteReads, 1);
  assert.equal(spanReads, 1);
  assert.equal(validFromReads, 1);
});

test('validateModelProposals rejects exotic built-ins, sparse arrays, -0 spans, and inherited binding dates', () => {
  const catalog = makeCatalog();
  const evidenceId = catalog.objects[0].id;

  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  Object.defineProperty(strippedError, Symbol.toStringTag, { value: 'Object' });
  const argsObj = (function () {
    return arguments;
  })();

  for (const exotic of [strippedError, argsObj, new Date(), new Map(), new Set()]) {
    assert.equal(validateModelProposals({ catalog, output: exotic }).ok, false);
    assert.equal(
      validateModelProposals({
        catalog,
        output: {
          format: 'ceg-model-proposals-1',
          model: exotic,
          concepts: [],
          relations: [],
          bindings: [],
        },
      }).ok,
      false
    );
  }

  // Sparse concepts array (huge and local-proto hole) rejected fail-closed.
  assert.equal(
    validateModelProposals({
      catalog,
      output: {
        format: 'ceg-model-proposals-1',
        model: { id: 'm', version: '1' },
        concepts: new Array(10_000_000),
        relations: [],
        bindings: [],
      },
    }).ok,
    false
  );

  // Normalize -0 span bounds to +0.
  const negZeroSpan = validateModelProposals({
    catalog,
    output: {
      format: 'ceg-model-proposals-1',
      model: { id: 'm', version: '1' },
      concepts: [
        {
          name: 'notice',
          evidenceId,
          span: { start: -0, end: 11 },
          quote: 'Termination',
        },
      ],
      relations: [],
      bindings: [],
    },
  });
  assert.equal(negZeroSpan.ok, true);
  assert.equal(Object.is(negZeroSpan.run.observations[0].span?.start, -0), false);

  // Inherited validFrom via local prototype must be ignored/rejected.
  const inheritedBinding = Object.assign(
    Object.create({ validFrom: '2026-01-15' }),
    {
      concept: 'notice',
      evidenceId,
      requirements: ['r1'],
      quote: 'Termination notice applies from 2026-01-15',
    }
  );
  const resInh = validateModelProposals({
    catalog,
    output: {
      format: 'ceg-model-proposals-1',
      model: { id: 'm', version: '1' },
      concepts: [],
      relations: [],
      bindings: [inheritedBinding],
    },
  });
  assert.equal(resInh.ok, false);
});
