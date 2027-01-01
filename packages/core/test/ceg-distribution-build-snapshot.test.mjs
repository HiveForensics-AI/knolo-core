import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import * as authoring from '../dist/experimental/kar/authoring/index.js';

function makeImageAndGraph() {
  const image = createKnowledgeImageV5({
    actor: 'test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('distribution build hardening fixture'),
        meta: { source: 'policy.md' },
      },
    ],
  });
  const compiled = authoring.compileCegSource({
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
  return { image, sidecar: compiled.sidecar };
}

test('validateCegBuild snapshots build identity fields once via own properties, validates digest format, and rejects stripped WeakRef/Promise', () => {
  const { image, sidecar } = makeImageAndGraph();
  const baseBuild = {
    format: 'ceg-build-1',
    identity: {
      semanticRoot: `sha256-${'a'.repeat(64)}`,
      sidecarDigest: `sha256-${'b'.repeat(64)}`,
      image: {
        knowledgeRoot: sidecar.knowledgeRoot,
        stateRoot: sidecar.stateRoot,
        objectRoot: sidecar.objectRoot,
        commitDigest: sidecar.commitDigest,
      },
    },
  };

  // Non-digest semanticRoot / sidecarDigest must fail closed as CEG_SOURCE_INVALID.
  const badSemantic = authoring.validateCegBuild({
    image: image.bytes,
    graph: sidecar,
    build: {
      ...baseBuild,
      identity: { ...baseBuild.identity, semanticRoot: 'not-a-digest' },
    },
  });
  assert.equal(badSemantic.ok, false);
  assert.equal(badSemantic.diagnostics[0].code, 'CEG_SOURCE_INVALID');

  const badSidecarDigest = authoring.validateCegBuild({
    image: image.bytes,
    graph: sidecar,
    build: {
      ...baseBuild,
      identity: { ...baseBuild.identity, sidecarDigest: 'not-a-digest' },
    },
  });
  assert.equal(badSidecarDigest.ok, false);
  assert.equal(badSidecarDigest.diagnostics[0].code, 'CEG_SOURCE_INVALID');

  // Single-read snapshot of identity.semanticRoot blocks getter TOCTOU between interpretBuild and comparison.
  let reads = 0;
  const toctouIdentity = {
    sidecarDigest: baseBuild.identity.sidecarDigest,
    image: baseBuild.identity.image,
  };
  Object.defineProperty(toctouIdentity, 'semanticRoot', {
    enumerable: true,
    get() {
      reads += 1;
      return reads === 1
        ? `sha256-${'0'.repeat(64)}`
        : baseBuild.identity.semanticRoot;
    },
  });
  const toctouRes = authoring.validateCegBuild({
    image: image.bytes,
    graph: sidecar,
    build: { format: 'ceg-build-1', identity: toctouIdentity },
  });
  assert.equal(reads, 1);
  assert.equal(toctouRes.ok, false);

  // Prototype-stripped WeakRef and Promise must be rejected by isPlain.
  const strippedWeakRef = Object.assign(
    Object.setPrototypeOf(new WeakRef({}), Object.prototype),
    baseBuild
  );
  assert.equal(
    authoring.validateCegBuild({
      image: image.bytes,
      graph: sidecar,
      build: strippedWeakRef,
    }).ok,
    false
  );

  const strippedPromise = Object.assign(
    Object.setPrototypeOf(Promise.resolve(), Object.prototype),
    baseBuild
  );
  assert.equal(
    authoring.validateCegBuild({
      image: image.bytes,
      graph: sidecar,
      build: strippedPromise,
    }).ok,
    false
  );
});
