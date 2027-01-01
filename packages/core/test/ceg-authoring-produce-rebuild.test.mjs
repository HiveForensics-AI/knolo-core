import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compileCegSource,
  produceCegSource,
  rebuildCegSource,
} from '../dist/experimental/kar/authoring/index.js';
import { createKnowledgeImageV5 } from '../dist/knowledge_image_v5.js';

function makeImage() {
  return createKnowledgeImageV5({
    actor: 'ceg-index-test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('alpha evidence text'),
        meta: { source: 'doc-a.txt' },
      },
    ],
  }).bytes;
}

const validSource = {
  format: 'ceg-source-1',
  concepts: { alpha: {} },
  evidence: { e1: { source: 'doc-a.txt' } },
  relations: [],
  bindings: [{ concept: 'alpha', evidence: 'e1', requirements: ['r1'] }],
  requirements: ['r1'],
};

test('produceCegSource validates returned CegSourceV1 instead of crashing or returning unvalidated sources', async () => {
  // Minimal source with omitted optional sections must normalize via interpretCegSource instead of crashing in canonicalCegSource
  const minimalRes = await produceCegSource({
    id: 'minimal-producer',
    version: '1.0.0',
    async produce() {
      return { format: 'ceg-source-1' };
    },
  });
  assert.equal(minimalRes.diagnostics.length, 0);
  assert.equal(minimalRes.source.format, 'ceg-source-1');
  assert.deepEqual(minimalRes.source.concepts, {});

  // Invalid CegSourceV1 must return structured error diagnostics instead of crashing or returning unvalidated output
  const invalidRes = await produceCegSource({
    id: 'bad-producer',
    version: '1.0.0',
    async produce() {
      return { format: 'ceg-source-1', concepts: 'invalid', relations: 123 };
    },
  });
  assert.equal(
    invalidRes.diagnostics.some((d) => d.severity === 'error'),
    true
  );

  // Returning null / non-object must fail with diagnostics instead of throwing raw TypeError on "'format' in produced"
  const nullRes = await produceCegSource({
    id: 'null-producer',
    version: '1.0.0',
    async produce() {
      return null;
    },
  });
  assert.equal(
    nullRes.diagnostics.some((d) => d.severity === 'error'),
    true
  );

  // Prototype-inherited format must not trick produceCegSource into taking the full-source branch
  Object.defineProperty(Object.prototype, 'format', {
    value: 'ceg-source-1',
    configurable: true,
    writable: true,
  });
  try {
    const fragRes = await produceCegSource({
      id: 'frag-producer',
      version: '1.0.0',
      async produce() {
        return { concepts: { alpha: {} } };
      },
    });
    assert.equal(fragRes.diagnostics.length, 0);
    assert.deepEqual(Object.keys(fragRes.source.concepts), ['alpha']);
  } finally {
    delete Object.prototype.format;
  }

  // Explicit wrong format must fail closed with CEG_SOURCE_INVALID instead of silently falling through to fragment merge
  const wrongFormatRes = await produceCegSource({
    id: 'wrong-format-producer',
    version: '1.0.0',
    async produce() {
      return { format: 'ceg-source-999', concepts: { alpha: {} } };
    },
  });
  assert.equal(
    wrongFormatRes.diagnostics.some(
      (d) => d.severity === 'error' && d.code === 'CEG_SOURCE_INVALID'
    ),
    true
  );

  // Malformed fragments must return structured diagnostics instead of throwing or spreading strings into characters
  const badBindingsFrag = await produceCegSource({
    id: 'bad-bindings-producer',
    version: '1.0.0',
    async produce() {
      return { concepts: { alpha: {} }, bindings: 42 };
    },
  });
  assert.equal(
    badBindingsFrag.diagnostics.some((d) => d.severity === 'error'),
    true
  );

  const badReqFrag = await produceCegSource({
    id: 'bad-req-producer',
    version: '1.0.0',
    async produce() {
      return { concepts: { alpha: {} }, requirements: 'abc' };
    },
  });
  assert.equal(
    badReqFrag.diagnostics.some((d) => d.severity === 'error'),
    true
  );
  assert.deepEqual(badReqFrag.source.requirements, []);

  // Valid CegSourceV1 still returns canonical source with no error diagnostics
  const okRes = await produceCegSource({
    id: 'ok-producer',
    version: '1.0.0',
    async produce() {
      return validSource;
    },
  });
  assert.equal(okRes.diagnostics.length, 0);
  assert.equal(okRes.source.format, 'ceg-source-1');
});

test('rebuildCegSource validates input object and ignores prototype-inherited previous sidecar', () => {
  const image = makeImage();
  const badRebuild = rebuildCegSource(null);
  assert.equal(badRebuild.compilation.ok, false);
  assert.equal(badRebuild.diff, null);

  const compiled = compileCegSource({ source: validSource, image });
  assert.equal(compiled.ok, true);

  // Inherited Object.prototype.previous must NOT trigger diffing
  Object.defineProperty(Object.prototype, 'previous', {
    value: compiled.sidecar,
    configurable: true,
    writable: true,
  });
  try {
    const rebuilt = rebuildCegSource({ source: validSource, image });
    assert.equal(rebuilt.compilation.ok, true);
    assert.equal(rebuilt.diff, null);
  } finally {
    delete Object.prototype.previous;
  }
});
