import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { validateKarSidecar } from '../dist/experimental/kar/index.js';
import {
  compileCegSource,
  openEvidenceCatalog,
} from '../dist/experimental/kar/authoring/index.js';

function makeImage() {
  return createKnowledgeImageV5({
    actor: 'test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Contract allows termination.'),
        meta: { source: 'policy.md' },
      },
    ],
  });
}

test('compileCegSource returns structured diagnostics for lone UTF-16 surrogates while preserving valid surrogate pairs', () => {
  const image = makeImage();
  const objId = image.objects[0].id;

  const badConcept = compileCegSource({
    image: image.bytes,
    source: {
      format: 'ceg-source-1',
      concepts: { ['bad\uD800concept']: {} },
      evidence: {},
      relations: [],
      bindings: [],
      requirements: [],
    },
  });
  assert.equal(badConcept.ok, false);
  assert.equal(badConcept.diagnostics[0].code, 'CEG_INVALID_IDENTIFIER');

  const badRelation = compileCegSource({
    image: image.bytes,
    source: {
      format: 'ceg-source-1',
      concepts: { a: {}, b: {} },
      evidence: {},
      relations: [{ from: 'a', type: 'rel\uDC00type', to: 'b' }],
      bindings: [],
      requirements: [],
    },
  });
  assert.equal(badRelation.ok, false);
  assert.equal(badRelation.diagnostics[0].code, 'CEG_INVALID_RELATION');

  const badReq = compileCegSource({
    image: image.bytes,
    source: {
      format: 'ceg-source-1',
      concepts: { a: {} },
      evidence: { e1: { objectId: objId } },
      relations: [],
      bindings: [{ concept: 'a', evidence: 'e1', requirements: ['req\uD800'] }],
      requirements: ['req\uD800'],
    },
  });
  assert.equal(badReq.ok, false);
  assert.equal(badReq.diagnostics[0].code, 'CEG_INVALID_IDENTIFIER');

  const badProv = compileCegSource({
    image: image.bytes,
    source: {
      format: 'ceg-source-1',
      concepts: { a: {} },
      evidence: { e1: { objectId: objId } },
      relations: [],
      bindings: [
        {
          concept: 'a',
          evidence: 'e1',
          requirements: ['notice'],
          provenance: 'clause\uD800',
        },
      ],
      requirements: ['notice'],
    },
  });
  assert.equal(badProv.ok, false);
  assert.equal(badProv.diagnostics[0].code, 'CEG_SOURCE_INVALID');

  // Valid astral Unicode surrogate pair still compiles cleanly.
  const validEmoji = compileCegSource({
    image: image.bytes,
    source: {
      format: 'ceg-source-1',
      concepts: { a: {} },
      evidence: { e1: { objectId: objId } },
      relations: [],
      bindings: [
        {
          concept: 'a',
          evidence: 'e1',
          requirements: ['notice'],
          provenance: 'clause-\uD83D\uDD12',
        },
      ],
      requirements: ['notice'],
    },
  });
  assert.equal(validEmoji.ok, true);
  assert.equal(
    validEmoji.sidecar.graph.bindings[0].provenance,
    'clause-\uD83D\uDD12'
  );
});

test('compileCegSource validates caller-supplied catalog roots so compiled sidecars always pass validateKarSidecar', () => {
  const image = makeImage();
  const opened = openEvidenceCatalog(image.bytes);
  assert.equal(opened.ok, true);
  const validSource = {
    format: 'ceg-source-1',
    concepts: { terminate: {} },
    evidence: { e1: { objectId: image.objects[0].id } },
    relations: [],
    bindings: [
      { concept: 'terminate', evidence: 'e1', requirements: ['notice'] },
    ],
    requirements: ['notice'],
  };

  // Explicit null catalog must fail closed instead of silently falling back to image.
  const nullCatalog = compileCegSource({
    image: image.bytes,
    catalog: null,
    source: validSource,
  });
  assert.equal(nullCatalog.ok, false);
  assert.equal(nullCatalog.diagnostics[0].code, 'CEG_IMAGE_REJECTED');

  // Missing or malformed root digests on a caller-supplied catalog must fail closed.
  for (const field of [
    'stateRoot',
    'objectRoot',
    'commitDigest',
    'knowledgeRoot',
  ]) {
    const badCatalog = { ...opened.catalog, [field]: 'not-a-sha256' };
    const res = compileCegSource({
      image: image.bytes,
      catalog: badCatalog,
      source: validSource,
    });
    assert.equal(res.ok, false, `expected failure for bad ${field}`);
    assert.equal(res.diagnostics[0].code, 'CEG_IMAGE_REJECTED');
  }

  // Valid catalog compiles and passes validateKarSidecar cleanly.
  const validRes = compileCegSource({
    image: image.bytes,
    catalog: opened.catalog,
    source: validSource,
  });
  assert.equal(validRes.ok, true);
  assert.equal(validateKarSidecar(validRes.sidecar).ok, true);
});

test('compileCegSource fails closed with CEG_IMAGE_REJECTED on revoked Proxy catalog or objects and snapshots catalog roots against TOCTOU', () => {
  const image = makeImage();
  const opened = openEvidenceCatalog(image.bytes);
  assert.equal(opened.ok, true);
  const validSource = {
    format: 'ceg-source-1',
    concepts: { terminate: {} },
    evidence: { e1: { objectId: image.objects[0].id } },
    relations: [],
    bindings: [
      { concept: 'terminate', evidence: 'e1', requirements: ['notice'] },
    ],
    requirements: ['notice'],
  };

  const { proxy: revokedCatalog, revoke: revokeCatalog } = Proxy.revocable(
    {},
    {}
  );
  revokeCatalog();
  const r1 = compileCegSource({
    image: image.bytes,
    catalog: revokedCatalog,
    source: validSource,
  });
  assert.equal(r1.ok, false);
  assert.equal(r1.diagnostics[0]?.code, 'CEG_IMAGE_REJECTED');

  const { proxy: revokedObjects, revoke: revokeObjects } = Proxy.revocable(
    [],
    {}
  );
  revokeObjects();
  const r2 = compileCegSource({
    image: image.bytes,
    catalog: {
      ...opened.catalog,
      objects: revokedObjects,
    },
    source: validSource,
  });
  assert.equal(r2.ok, false);
  assert.equal(r2.diagnostics[0]?.code, 'CEG_IMAGE_REJECTED');

  let reads = 0;
  const toctouCatalog = {
    objects: opened.catalog.objects,
    stateRoot: opened.catalog.stateRoot,
    objectRoot: opened.catalog.objectRoot,
    commitDigest: opened.catalog.commitDigest,
    get knowledgeRoot() {
      reads += 1;
      return reads === 1 ? opened.catalog.knowledgeRoot : 'not-a-digest';
    },
  };
  const r3 = compileCegSource({
    image: image.bytes,
    catalog: toctouCatalog,
    source: validSource,
  });
  assert.equal(reads, 1);
  assert.equal(r3.ok, true);
  assert.equal(r3.sidecar.graph.knowledgeRoot, opened.catalog.knowledgeRoot);
  assert.equal(validateKarSidecar(r3.sidecar).ok, true);
});
