import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createCegSource,
  mergeCegSources,
} from '../dist/experimental/kar/authoring/source.js';

test('mergeCegSources reads part fields once without TOCTOU and rejects exotic built-ins and sparse arrays', () => {
  let conceptsReads = 0;
  let evidenceReads = 0;
  let relationsReads = 0;
  const part = {};
  Object.defineProperty(part, 'concepts', {
    enumerable: true,
    get() {
      conceptsReads += 1;
      return { alpha: { label: 'Alpha' } };
    },
  });
  Object.defineProperty(part, 'evidence', {
    enumerable: true,
    get() {
      evidenceReads += 1;
      return { e1: { source: 'doc.md' } };
    },
  });
  Object.defineProperty(part, 'relations', {
    enumerable: true,
    get() {
      relationsReads += 1;
      return [];
    },
  });

  const merged = mergeCegSources([part]);
  assert.equal(merged.diagnostics.length, 0);
  assert.equal(conceptsReads, 1);
  assert.equal(evidenceReads, 1);
  assert.equal(relationsReads, 1);
  assert.deepEqual(Object.keys(merged.source.concepts), ['alpha']);

  // Exotic built-ins (including prototype-stripped/tag-spoofed Errors and arguments) rejected.
  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  Object.defineProperty(strippedError, Symbol.toStringTag, { value: 'Object' });
  const argsObj = (function () {
    return arguments;
  })();

  for (const exotic of [strippedError, argsObj, new Date(), new Map(), new Set()]) {
    const resPart = mergeCegSources([exotic]);
    assert.equal(
      resPart.diagnostics.some((d) => d.code === 'CEG_SOURCE_INVALID'),
      true
    );
    const resConcepts = mergeCegSources([{ concepts: exotic }]);
    assert.equal(
      resConcepts.diagnostics.some((d) => d.code === 'CEG_SOURCE_INVALID'),
      true
    );
  }

  // Huge sparse parts array and sparse relations array fail closed immediately.
  const hugeSparse = mergeCegSources(new Array(10_000_000));
  assert.equal(hugeSparse.diagnostics[0].code, 'CEG_SOURCE_INVALID');

  const localProto = Object.create(Array.prototype);
  localProto[1] = { from: 'a', type: 'supports', to: 'b' };
  // eslint-disable-next-line no-sparse-arrays
  const sparseRels = Object.setPrototypeOf([{ from: 'a', type: 'supports', to: 'b' }, ,], localProto);
  const resSparseRel = mergeCegSources([{ relations: sparseRels }]);
  assert.equal(
    resSparseRel.diagnostics.some((d) => d.code === 'CEG_SOURCE_INVALID'),
    true
  );

  // Throwing getter on part returns diagnostic instead of uncaught throw.
  const throwingPart = {};
  Object.defineProperty(throwingPart, 'concepts', {
    enumerable: true,
    get() {
      throw new Error('boom');
    },
  });
  const resThrow = mergeCegSources([throwingPart]);
  assert.equal(
    resThrow.diagnostics.some((d) => d.code === 'CEG_SOURCE_INVALID'),
    true
  );
});

test('CegSourceBuilder validates plain inputs for concept, evidence selector, and bind', () => {
  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  assert.throws(() => createCegSource().concept('a', strippedError), TypeError);
  assert.throws(() => createCegSource().evidence('e1', strippedError), TypeError);
  assert.throws(
    () => createCegSource().evidence('e1', { meta: new Map() }),
    TypeError
  );
  assert.throws(() => createCegSource().bind('a', strippedError), TypeError);
  assert.throws(
    // eslint-disable-next-line no-sparse-arrays
    () => createCegSource().bind('a', { evidence: 'e1', requirements: ['r1', ,] }),
    TypeError
  );

  // Selector meta getter read once.
  let metaReads = 0;
  const sel = {};
  Object.defineProperty(sel, 'meta', {
    enumerable: true,
    get() {
      metaReads += 1;
      return { source: 'doc.md' };
    },
  });
  const built = createCegSource().evidence('e1', sel).build();
  assert.equal(metaReads, 1);
  assert.equal(built.source.evidence.e1.meta.source, 'doc.md');
});
