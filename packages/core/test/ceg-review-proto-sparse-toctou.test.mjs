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

test('reviewCegSource preserves own __proto__ keys without prototype mutation and ignores custom prototype traps', () => {
  const conceptsWithProto = JSON.parse(
    '{"__proto__":{"label":"ProtoConcept"},"alpha":{"label":"Alpha"}}'
  );
  const evidenceWithProto = JSON.parse(
    '{"__proto__":{"source":"doc.md"},"e1":{"source":"doc.md"}}'
  );
  const metaWithProto = JSON.parse('{"__proto__":"v","tag":"legal"}');
  const catalog = {
    objects: [
      {
        id: 'obj-1',
        kind: 'chunk',
        source: 'doc.md',
        meta: metaWithProto,
        text: 'Evidence text',
      },
    ],
    stateRoot: 's',
    objectRoot: 'o',
    commitDigest: 'c',
    knowledgeRoot: 'k',
  };

  const res = reviewCegSource(
    baseSource({
      concepts: conceptsWithProto,
      evidence: evidenceWithProto,
      bindings: [
        {
          concept: 'alpha',
          evidence: 'e1',
          requirements: ['r1'],
        },
      ],
    }),
    catalog
  );
  // Linting must run normally (not abort with CEG_SOURCE_INVALID from prototype mutation).
  assert.equal(
    res.diagnostics.some((d) => d.code === 'CEG_SOURCE_INVALID'),
    false
  );
  assert.ok(
    res.concepts.some(
      (c) => c.name === '__proto__' && c.label === 'ProtoConcept'
    )
  );
  assert.equal(res.bindings[0]?.evidenceId, 'obj-1');

  // Local custom prototype setters must never be invoked and non-plain prototype records fail cleanly.
  let setterFired = false;
  const customProto = {};
  Object.defineProperty(customProto, 'protoSetterTrap', {
    configurable: true,
    set() {
      setterFired = true;
    },
  });
  const protoMeta = Object.create(customProto);
  Object.defineProperty(protoMeta, 'protoSetterTrap', {
    value: 'ok',
    enumerable: true,
    writable: true,
    configurable: true,
  });
  const trappedCatalog = {
    ...catalog,
    objects: [
      {
        ...catalog.objects[0],
        meta: protoMeta,
      },
    ],
  };
  const protoCatalogRes = reviewCegSource(baseSource(), trappedCatalog);
  assert.equal(setterFired, false);
  assert.ok(
    protoCatalogRes.diagnostics.some(
      (d) => d.code === 'CEG_IMAGE_REJECTED' && d.path === 'catalog'
    )
  );

  // Null-prototype dictionaries with ordinary keys work cleanly without prototype lookup.
  const nullMeta = Object.assign(Object.create(null), {
    protoSetterTrap: 'ok',
  });
  const nullConcepts = Object.assign(Object.create(null), {
    protoSetterTrap: { label: 'Trap' },
  });
  const nullEvidence = Object.assign(Object.create(null), {
    protoSetterTrap: { source: 'doc.md' },
  });
  const nullRes = reviewCegSource(
    baseSource({
      concepts: nullConcepts,
      evidence: nullEvidence,
      relations: [
        {
          from: 'protoSetterTrap',
          type: 'supports',
          to: 'protoSetterTrap',
          protoSetterTrap: 'x',
        },
      ],
      bindings: [
        {
          concept: 'protoSetterTrap',
          evidence: 'protoSetterTrap',
          requirements: ['r1'],
          protoSetterTrap: 'y',
        },
      ],
    }),
    {
      ...catalog,
      objects: [{ ...catalog.objects[0], meta: nullMeta }],
    }
  );
  assert.equal(setterFired, false);
  assert.equal(
    nullRes.diagnostics.some((d) => d.code === 'CEG_SOURCE_INVALID'),
    false
  );
  assert.equal(nullRes.bindings[0]?.evidenceId, 'obj-1');
});

test('reviewCegSource preserves sparse holes in binding.requirements and guards length mutation', () => {
  const sparseReqs = ['r1', , 'r2'];
  const sparseRes = reviewCegSource(
    baseSource({
      bindings: [
        {
          concept: 'alpha',
          evidence: 'e1',
          requirements: sparseReqs,
        },
      ],
      requirements: ['r1', 'r2'],
    })
  );
  assert.ok(
    sparseRes.diagnostics.some(
      (d) => d.code === 'CEG_SOURCE_INVALID' && d.path === 'bindings[0]'
    ),
    'sparse binding.requirements must trigger CEG_SOURCE_INVALID instead of silently compacting'
  );

  // Length-mutating binding.requirements getter must fail closed cleanly.
  const growingReqs = ['r1'];
  Object.defineProperty(growingReqs, '0', {
    enumerable: true,
    configurable: true,
    get() {
      growingReqs.push('r2');
      return 'r1';
    },
  });
  const mutatedRes = reviewCegSource(
    baseSource({
      bindings: [
        {
          concept: 'alpha',
          evidence: 'e1',
          requirements: growingReqs,
        },
      ],
    })
  );
  assert.ok(
    mutatedRes.diagnostics.some(
      (d) => d.code === 'CEG_SOURCE_INVALID' && d.path === 'bindings[0]'
    )
  );
});

test('reviewCegSource and renderCegReview read concept labels and review fields once and catch throwing getters', () => {
  let labelReads = 0;
  let emptyLabelReads = 0;
  const conceptWithGetter = {};
  Object.defineProperty(conceptWithGetter, 'label', {
    enumerable: true,
    configurable: true,
    get() {
      labelReads += 1;
      return labelReads === 1 ? 'AlphaOnce' : 'MutatedSecondRead';
    },
  });
  const emptyConceptWithGetter = {};
  Object.defineProperty(emptyConceptWithGetter, 'label', {
    enumerable: true,
    configurable: true,
    get() {
      emptyLabelReads += 1;
      return emptyLabelReads === 1 ? 'BlankOnce' : 123;
    },
  });
  const throwingConcept = {};
  Object.defineProperty(throwingConcept, 'label', {
    enumerable: true,
    configurable: true,
    get() {
      throw new Error('label getter boom');
    },
  });

  const reviewed = reviewCegSource(
    baseSource({
      concepts: {
        '': emptyConceptWithGetter,
        alpha: conceptWithGetter,
        beta: throwingConcept,
      },
    })
  );
  assert.equal(labelReads, 1);
  assert.equal(emptyLabelReads, 1);
  assert.equal(
    reviewed.concepts.find((c) => c.name === 'alpha')?.label,
    'AlphaOnce'
  );
  assert.equal(
    reviewed.concepts.find((c) => c.name === '')?.label,
    'BlankOnce'
  );
  assert.equal(reviewed.concepts.find((c) => c.name === 'beta')?.label, null);

  // Single-read and throwing-getter checks for renderCegReview.
  const counts = {};
  function onceProp(obj, key, firstVal, secondVal = 999) {
    counts[key] = 0;
    Object.defineProperty(obj, key, {
      enumerable: true,
      configurable: true,
      get() {
        counts[key] += 1;
        return counts[key] === 1 ? firstVal : secondVal;
      },
    });
  }

  const conceptRow = {};
  onceProp(conceptRow, 'name', 'alpha');
  onceProp(conceptRow, 'label', 'AlphaLabel');
  onceProp(conceptRow, 'nodeId', 'n-alpha');

  const relationRow = {};
  onceProp(relationRow, 'from', 'alpha');
  onceProp(relationRow, 'type', 'supports');
  onceProp(relationRow, 'to', 'beta');

  const reqs = [];
  let req0Reads = 0;
  Object.defineProperty(reqs, '0', {
    enumerable: true,
    configurable: true,
    get() {
      req0Reads += 1;
      return req0Reads === 1 ? 'req-once' : 42;
    },
  });

  const bindingRow = { requirements: reqs, authority: 7 };
  onceProp(bindingRow, 'concept', 'alpha');
  onceProp(bindingRow, 'evidence', 'e1');
  onceProp(bindingRow, 'evidenceId', 'ev-1');
  onceProp(bindingRow, 'validFrom', '2026-01-01');
  onceProp(bindingRow, 'validUntil', '2026-12-31');
  onceProp(bindingRow, 'excerpt', 'Short excerpt');

  const diagRow = {};
  onceProp(diagRow, 'severity', 'warning');
  onceProp(diagRow, 'code', 'W_TEST');
  onceProp(diagRow, 'path', 'concepts.alpha');
  onceProp(diagRow, 'message', 'Just once');

  const rendered = renderCegReview({
    concepts: [conceptRow],
    relations: [relationRow],
    bindings: [bindingRow],
    diagnostics: [diagRow],
  });
  for (const [key, count] of Object.entries(counts)) {
    assert.equal(count, 1, `expected single read for ${key}, got ${count}`);
  }
  assert.equal(req0Reads, 1);
  assert.match(rendered, /AlphaLabel/);
  assert.match(rendered, /req-once/);
  assert.match(rendered, /Short excerpt/);
  assert.match(rendered, /W_TEST/);

  // Throwing getters on review or nested fields must not throw.
  const throwingReview = {
    get concepts() {
      throw new Error('review getter boom');
    },
    relations: [],
    bindings: [],
    diagnostics: [],
  };
  assert.equal(
    renderCegReview(throwingReview),
    'CEG SOURCE REVIEW\ninvalid review'
  );

  const throwingRow = {};
  Object.defineProperty(throwingRow, 'name', {
    enumerable: true,
    get() {
      throw new Error('row boom');
    },
  });
  const safeOut = renderCegReview({
    concepts: [throwingRow],
    relations: [],
    bindings: [],
    diagnostics: [],
  });
  assert.match(safeOut, /CONCEPTS/);
});
