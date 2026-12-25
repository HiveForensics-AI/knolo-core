import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { compileCegSource } from '../dist/experimental/kar/authoring/index.js';
import { createKarSession, KarError } from '../dist/experimental/kar/index.js';

test('createKarSession and loadKarBundle reject sidecars with unresolved evidence bindings', () => {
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
  const chunkId = image.objects[0].id;
  const compiled = compileCegSource({
    image: image.bytes,
    source: {
      format: 'ceg-source-1',
      concepts: { terminate: { label: 'Terminate' } },
      evidence: { e1: { objectId: chunkId } },
      relations: [],
      bindings: [
        { concept: 'terminate', evidence: 'e1', requirements: ['notice'] },
      ],
      requirements: ['notice'],
    },
  });
  assert.equal(compiled.ok, true);

  const validSession = createKarSession({
    image: image.bytes,
    graph: compiled.sidecar,
  });
  assert.equal(validSession.kind, 'v5');

  const forgedSidecar = structuredClone(compiled.sidecar);
  forgedSidecar.graph.bindings[0].evidenceId = `sha256-${'f'.repeat(64)}`;

  assert.throws(
    () => createKarSession({ image: image.bytes, graph: forgedSidecar }),
    (err) => err instanceof KarError && err.code === 'KAR_GRAPH_NOT_BOUND'
  );
});
