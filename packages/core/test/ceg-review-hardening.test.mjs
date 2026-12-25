import assert from 'node:assert/strict';
import test from 'node:test';
import {
  renderCegReview,
  reviewCegSource,
} from '../dist/experimental/kar/authoring/index.js';

function baseSource(overrides = {}) {
  return {
    format: 'ceg-source-1',
    concepts: { alpha: { label: 'Alpha' } },
    evidence: { e1: { source: 'doc.md' } },
    relations: [],
    bindings: [
      {
        concept: 'alpha',
        evidence: 'e1',
        requirements: ['r1'],
        authority: 5,
      },
    ],
    requirements: ['r1'],
    ...overrides,
  };
}

test('reviewCegSource guards empty concept keys, malformed/sparse requirements, and malformed catalogs without crashing', () => {
  // Empty concept key "" previously threw TypeError from cegNodeId('').
  const emptyConcept = reviewCegSource(
    baseSource({ concepts: { '': { label: 'Blank' }, alpha: { label: 'Alpha' } } })
  );
  assert.ok(
    emptyConcept.diagnostics.some((d) => d.code === 'CEG_INVALID_IDENTIFIER')
  );
  assert.equal(
    emptyConcept.concepts.find((c) => c.name === '')?.nodeId,
    ''
  );
  assert.match(renderCegReview(emptyConcept), /CEG_INVALID_IDENTIFIER/);

  // Non-iterable and sparse source.requirements must emit CEG_SOURCE_INVALID instead of crashing lintCegSource.
  for (const badReqs of [123, null, {}, [, 'r1'], [42]]) {
    const res = reviewCegSource(baseSource({ requirements: badReqs }));
    assert.ok(
      res.diagnostics.some(
        (d) => d.code === 'CEG_SOURCE_INVALID' && d.path === 'requirements'
      )
    );
  }

  // Malformed catalog must emit CEG_IMAGE_REJECTED at 'catalog' instead of crashing.
  for (const badCatalog of [
    null,
    {},
    { objects: 'not-array' },
    { objects: [null] },
    { objects: new Array(1) },
    new Map(),
  ]) {
    const res = reviewCegSource(baseSource(), badCatalog);
    assert.ok(
      res.diagnostics.some(
        (d) => d.code === 'CEG_IMAGE_REJECTED' && d.path === 'catalog'
      )
    );
  }
});

test('reviewCegSource rejects non-plain records, sanitizes non-safe-integer authorities, and snapshots getters once', () => {
  // Non-plain source / concepts / evidence fail closed cleanly.
  for (const badSource of [
    new Date(),
    new Map(),
    new Uint8Array(4),
    baseSource({ concepts: new Map() }),
    baseSource({ evidence: new Date() }),
  ]) {
    const res = reviewCegSource(badSource);
    assert.equal(res.diagnostics[0]?.code, 'CEG_SOURCE_INVALID');
  }

  // NaN, Infinity, -0, and float binding.authority must sanitize to null.
  for (const badAuthority of [Number.NaN, Infinity, -Infinity, -0, 1.5]) {
    const res = reviewCegSource(
      baseSource({
        bindings: [
          {
            concept: 'alpha',
            evidence: 'e1',
            requirements: ['r1'],
            authority: badAuthority,
          },
        ],
      })
    );
    assert.equal(res.bindings[0]?.authority, null);
  }

  // Single-read snapshot prevents getter TOCTOU between lintCegSource and output construction.
  let conceptsReads = 0;
  const getterSource = baseSource();
  Object.defineProperty(getterSource, 'concepts', {
    enumerable: true,
    configurable: true,
    get() {
      conceptsReads += 1;
      return conceptsReads === 1
        ? { alpha: { label: 'Alpha' } }
        : { tampered: { label: 'Tampered' } };
    },
  });
  const snapRes = reviewCegSource(getterSource);
  assert.equal(conceptsReads, 1);
  assert.deepEqual(
    snapRes.concepts.map((c) => c.name),
    ['alpha']
  );
});

test('renderCegReview handles null/malformed/sparse review objects and undefined authority cleanly', () => {
  for (const badReview of [
    null,
    undefined,
    'text',
    new Map(),
    {},
    { concepts: [], relations: null, bindings: [], diagnostics: [] },
  ]) {
    assert.equal(renderCegReview(badReview), 'CEG SOURCE REVIEW\ninvalid review');
  }

  const sparseConcepts = new Array(2);
  sparseConcepts[0] = { name: 'alpha', label: 'Alpha', nodeId: 'n1' };
  const rendered = renderCegReview({
    concepts: sparseConcepts,
    relations: [null, { from: 'alpha', type: 'supports', to: 'beta', relationId: 'r1' }],
    bindings: [
      null,
      {
        concept: 'alpha',
        evidence: 'e1',
        evidenceId: null,
        excerpt: null,
        requirements: ['r1', , 42],
        authority: undefined,
        validFrom: null,
        validUntil: null,
      },
    ],
    diagnostics: [null],
  });
  assert.match(rendered, /authority \(none\)/);
  assert.doesNotMatch(rendered, /authority undefined/);
  assert.doesNotMatch(rendered, /DIAGNOSTICS/);
});
