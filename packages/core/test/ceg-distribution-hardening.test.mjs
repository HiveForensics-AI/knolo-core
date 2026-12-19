import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  compileCegSource,
  parseCegSource,
} from '../dist/kar/authoring/index.js';
import {
  buildDistributionFiles,
  checkCegFreshness,
  loadKarBundle,
  validateCegBuild,
} from '../dist/experimental/kar/authoring/distribution.js';

function makeFixture() {
  const image = createKnowledgeImageV5({
    actor: 'test',
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Annual refunds stay within 30 days.'),
        meta: { source: 'policy.md' },
      },
    ],
  });
  const parsed = parseCegSource(
    JSON.stringify({
      format: 'ceg-source-1',
      concepts: { refund: {} },
      evidence: { e1: { source: 'policy.md' } },
      relations: [],
      bindings: [{ concept: 'refund', evidence: 'e1', requirements: ['r1'] }],
      requirements: ['r1'],
    })
  );
  assert.equal(parsed.ok, true);
  const compiled = compileCegSource({ source: parsed.source, image: image.bytes });
  assert.equal(compiled.ok, true);
  const graphBytes = new TextEncoder().encode(JSON.stringify(compiled.sidecar));
  return { image, compiled, graphBytes };
}

test('CEG distribution helpers fail closed on non-object inputs, non-Uint8Array buffers, and inherited/malformed build records', () => {
  const { image, compiled, graphBytes } = makeFixture();

  // Valid round-trip succeeds cleanly.
  const built = buildDistributionFiles({
    image: image.bytes,
    graphBytes,
    graph: compiled.sidecar,
  });
  assert.equal(built.ok, true);
  const loaded = loadKarBundle({
    image: image.bytes,
    graph: compiled.sidecar,
    manifest: built.manifest,
    graphBytes,
  });
  assert.equal(loaded.ok, true);
  assert.equal(
    validateCegBuild({
      image: image.bytes,
      graph: compiled.sidecar,
      build: compiled.buildInfo,
    }).ok,
    true
  );

  // Non-object inputs and non-Uint8Array byte fields return diagnostics instead of throwing.
  for (const bad of [null, undefined, [], 'bad']) {
    assert.equal(buildDistributionFiles(bad).ok, false);
    assert.equal(loadKarBundle(bad).ok, false);
    assert.equal(checkCegFreshness(bad).ok, false);
    assert.equal(validateCegBuild(bad).ok, false);
  }
  assert.equal(
    buildDistributionFiles({
      image: 'not-bytes',
      graphBytes,
      graph: compiled.sidecar,
    }).ok,
    false
  );
  assert.equal(
    loadKarBundle({
      image: image.bytes,
      graph: compiled.sidecar,
      manifest: built.manifest,
      graphBytes: 'not-bytes',
    }).ok,
    false
  );

  // Inherited build record fields and non-digest roots must fail closed.
  assert.equal(
    validateCegBuild({
      image: image.bytes,
      graph: compiled.sidecar,
      build: Object.create(compiled.buildInfo),
    }).ok,
    false
  );
  assert.equal(
    validateCegBuild({
      image: image.bytes,
      graph: compiled.sidecar,
      build: {
        ...compiled.buildInfo,
        identity: Object.create(compiled.buildInfo.identity),
      },
    }).ok,
    false
  );
  assert.equal(
    validateCegBuild({
      image: image.bytes,
      graph: compiled.sidecar,
      build: {
        ...compiled.buildInfo,
        identity: {
          ...compiled.buildInfo.identity,
          semanticRoot: 'not-a-digest',
        },
      },
    }).ok,
    false
  );
});
