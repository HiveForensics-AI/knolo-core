import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { openEvidenceCatalog } from '../dist/experimental/kar/authoring/catalog.js';
import {
  compileCegSource,
  serializeCegBuild,
} from '../dist/experimental/kar/authoring/compile.js';

function makeFixture() {
  const image = createKnowledgeImageV5({
    actor: 'compile-hardening-test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Contract allows termination.'),
        meta: { source: 'policy.md' },
      },
    ],
  });
  const source = {
    format: 'ceg-source-1',
    concepts: { terminate: { label: 'Terminate' } },
    evidence: { e1: { objectId: image.objects[0].id } },
    relations: [],
    bindings: [{ concept: 'terminate', evidence: 'e1', requirements: ['notice'] }],
    requirements: ['notice'],
  };
  const opened = openEvidenceCatalog(image.bytes);
  assert.equal(opened.ok, true);
  return { image, source, catalog: opened.catalog };
}

test('compileCegSource reads input.catalog and catalog roots once without TOCTOU', () => {
  const { image, source, catalog } = makeFixture();
  let catalogReads = 0;
  let knowledgeRootReads = 0;
  const trackedCatalog = { ...catalog };
  Object.defineProperty(trackedCatalog, 'knowledgeRoot', {
    enumerable: true,
    get() {
      knowledgeRootReads += 1;
      return catalog.knowledgeRoot;
    },
  });
  const input = { source, image: image.bytes };
  Object.defineProperty(input, 'catalog', {
    enumerable: true,
    get() {
      catalogReads += 1;
      return trackedCatalog;
    },
  });

  const compiled = compileCegSource(input);
  assert.equal(compiled.ok, true);
  assert.equal(catalogReads, 1);
  assert.equal(knowledgeRootReads, 1);
});

test('compileCegSource rejects non-plain inputs, inherited fields, exotic built-ins, and malformed catalogs', () => {
  const { image, source, catalog } = makeFixture();

  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  const tagSpoofedError = Object.setPrototypeOf(new Error('x'), null);
  Object.defineProperty(tagSpoofedError, Symbol.toStringTag, { value: 'Object' });
  const argsObj = (function () {
    return arguments;
  })();
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();

  for (const bad of [
    null,
    undefined,
    'str',
    42,
    [],
    strippedError,
    tagSpoofedError,
    argsObj,
    new Date(),
    new Map(),
    new WeakRef({}),
    revoked,
  ]) {
    const res = compileCegSource(bad);
    assert.equal(res.ok, false);
    assert.equal(res.diagnostics[0].code, 'CEG_SOURCE_INVALID');

    if (bad !== undefined) {
      const badCat = compileCegSource({ source, image: image.bytes, catalog: bad });
      assert.equal(badCat.ok, false);
      assert.equal(badCat.diagnostics[0].code, 'CEG_IMAGE_INVALID');
    }
  }

  // Inherited input fields via local prototype must not be read.
  const inheritedInput = Object.create({ source, image: image.bytes, catalog });
  const resInherited = compileCegSource(inheritedInput);
  assert.equal(resInherited.ok, false);

  // Sparse catalog.objects must be rejected.
  // eslint-disable-next-line no-sparse-arrays
  const sparseCatalog = { ...catalog, objects: [catalog.objects[0], ,] };
  const resSparse = compileCegSource({ source, image: image.bytes, catalog: sparseCatalog });
  assert.equal(resSparse.ok, false);
  assert.equal(resSparse.diagnostics[0].code, 'CEG_IMAGE_INVALID');
});

test('serializeCegBuild validates own plain build record and rejects exotic built-ins and inherited format', () => {
  const { image, source } = makeFixture();
  const compiled = compileCegSource({ source, image: image.bytes });
  assert.equal(compiled.ok, true);
  assert.ok(serializeCegBuild(compiled.buildInfo).endsWith('\n'));

  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  strippedError.format = compiled.buildInfo.format;
  strippedError.identity = compiled.buildInfo.identity;

  for (const bad of [
    null,
    undefined,
    [],
    new Map(),
    strippedError,
    Object.create(compiled.buildInfo),
    { format: 'wrong', identity: {} },
    { format: compiled.buildInfo.format, identity: strippedError },
  ]) {
    assert.throws(() => serializeCegBuild(bad), TypeError);
  }
});
