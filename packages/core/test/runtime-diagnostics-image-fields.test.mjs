import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  inspectKnowledgeRuntimeV5,
  verifyKnowledgeRuntimeDiagnosticsV5,
} from '../dist/index.js';

test('inspectKnowledgeRuntimeV5 rejects array holes and same-length tampered in-memory image fields', () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'source',
        bytes: new TextEncoder().encode('diagnostics'),
        meta: { owner: 'ops' },
      },
    ],
  });
  const validDiagnostics = inspectKnowledgeRuntimeV5({ image });

  const sparseObjects = new Array(image.objects.length);
  assert.throws(
    () =>
      inspectKnowledgeRuntimeV5({
        image: { ...image, objects: sparseObjects },
      }),
    /Malformed V5 runtime diagnostics image/i
  );

  const sparseEvents = new Array(image.events.length);
  assert.throws(
    () =>
      inspectKnowledgeRuntimeV5({ image: { ...image, events: sparseEvents } }),
    /Malformed V5 runtime diagnostics image/i
  );

  const sparseSegments = new Array(image.segments.length);
  assert.throws(
    () =>
      inspectKnowledgeRuntimeV5({
        image: { ...image, segments: sparseSegments },
      }),
    /Malformed V5 runtime diagnostics image/i
  );

  const forgedObjectId = {
    ...image,
    objects: [{ ...image.objects[0], id: 'sha256-' + '0'.repeat(64) }],
  };
  assert.throws(
    () => inspectKnowledgeRuntimeV5({ image: forgedObjectId }),
    /image mismatch/i
  );
  assert.throws(
    () =>
      verifyKnowledgeRuntimeDiagnosticsV5(
        { image: forgedObjectId },
        validDiagnostics
      ),
    /image mismatch/i
  );

  const forgedObjectBytes = {
    ...image,
    objects: [
      { ...image.objects[0], bytes: new TextEncoder().encode('tampered!!!') },
    ],
  };
  assert.throws(
    () => inspectKnowledgeRuntimeV5({ image: forgedObjectBytes }),
    /image mismatch/i
  );

  const forgedEvent = {
    ...image,
    events: [{ ...image.events[0], kind: 'forged.event' }],
  };
  assert.throws(
    () => inspectKnowledgeRuntimeV5({ image: forgedEvent }),
    /image mismatch/i
  );

  const forgedSegment = {
    ...image,
    segments: [{ ...image.segments[0], digest: 'sha256-' + 'f'.repeat(64) }],
  };
  assert.throws(
    () => inspectKnowledgeRuntimeV5({ image: forgedSegment }),
    /image mismatch/i
  );

  const negZeroSegment = {
    ...image,
    segments: [{ ...image.segments[0], flags: -0 }],
  };
  assert.throws(
    () => inspectKnowledgeRuntimeV5({ image: negZeroSegment }),
    /image mismatch/i
  );

  const forgedCommitActor = {
    ...image,
    commit: { ...image.commit, actor: 'forged-actor' },
  };
  assert.throws(
    () => inspectKnowledgeRuntimeV5({ image: forgedCommitActor }),
    /image mismatch/i
  );

  const forgedSuperblock = {
    ...image,
    activeSuperblock: image.activeSuperblock === 'A' ? 'B' : 'A',
  };
  assert.throws(
    () => inspectKnowledgeRuntimeV5({ image: forgedSuperblock }),
    /image mismatch/i
  );

  verifyKnowledgeRuntimeDiagnosticsV5({ image }, validDiagnostics);
});
