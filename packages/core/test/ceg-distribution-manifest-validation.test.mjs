import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  buildDistributionFiles,
  compileCegSource,
  loadKarBundle,
} from '../dist/experimental/kar/authoring/index.js';

test('loadKarBundle validates required distribution manifest filenames, digests, and own properties', () => {
  const image = createKnowledgeImageV5({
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
  const compiled = compileCegSource({
    image: image.bytes,
    source: {
      format: 'ceg-source-1',
      concepts: { terminate: { label: 'Terminate' } },
      evidence: { e1: { objectId: image.objects[0].id } },
      relations: [],
      bindings: [
        { concept: 'terminate', evidence: 'e1', requirements: ['notice'] },
      ],
      requirements: ['notice'],
    },
  });
  assert.equal(compiled.ok, true);

  const dist = buildDistributionFiles({
    image: image.bytes,
    graph: compiled.sidecar,
    graphBytes: new TextEncoder().encode(JSON.stringify(compiled.sidecar)),
  });
  assert.equal(dist.ok, true);
  const validManifest = dist.manifest;
  assert.equal(
    loadKarBundle({
      image: image.bytes,
      graph: compiled.sidecar,
      manifest: validManifest,
    }).ok,
    true
  );

  // Missing image.file, kar.file, and kar.sha256 must fail closed.
  const missingFields = structuredClone(validManifest);
  delete missingFields.image.file;
  delete missingFields.kar.file;
  delete missingFields.kar.sha256;
  const r1 = loadKarBundle({
    image: image.bytes,
    graph: compiled.sidecar,
    manifest: missingFields,
  });
  assert.equal(r1.ok, false);
  assert.equal(r1.diagnostics[0].code, 'CEG_MANIFEST_MISMATCH');

  // Forged filename / bad digest format must fail closed.
  const forged = structuredClone(validManifest);
  forged.image.file = '../evil.knolo';
  forged.kar.sha256 = 'not-a-digest';
  const r2 = loadKarBundle({
    image: image.bytes,
    graph: compiled.sidecar,
    manifest: forged,
  });
  assert.equal(r2.ok, false);
  assert.equal(r2.diagnostics[0].code, 'CEG_MANIFEST_MISMATCH');

  // Inherited prototype fields must be rejected.
  const inherited = Object.create(validManifest);
  const r3 = loadKarBundle({
    image: image.bytes,
    graph: compiled.sidecar,
    manifest: inherited,
  });
  assert.equal(r3.ok, false);
  assert.equal(r3.diagnostics[0].code, 'CEG_MANIFEST_MISMATCH');
});
