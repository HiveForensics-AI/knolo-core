import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  inspectKnowledgeRuntimeV5,
  verifyKnowledgeRuntimeDiagnosticsV5,
} from '../dist/index.js';

test('inspectKnowledgeRuntimeV5 rejects tampered in-memory image fields that disagree with image.bytes', () => {
  const image = createKnowledgeImageV5({
    objects: [{ kind: 'source', bytes: new TextEncoder().encode('real'), meta: {} }],
  });

  const forgedStateRoot = { ...image, stateRoot: 'sha256-' + '0'.repeat(64) };
  assert.throws(() => inspectKnowledgeRuntimeV5({ image: forgedStateRoot }), /image mismatch/i);

  const forgedObjects = { ...image, objects: [] };
  assert.throws(() => inspectKnowledgeRuntimeV5({ image: forgedObjects }), /image mismatch/i);

  const forgedCommit = { ...image, commit: { ...image.commit, sequence: image.commit.sequence + 99 } };
  assert.throws(() => inspectKnowledgeRuntimeV5({ image: forgedCommit }), /image mismatch/i);

  const inheritedImage = Object.assign(
    Object.create({
      bytes: image.bytes,
      commitDigest: image.commitDigest,
      commit: image.commit,
      events: image.events,
      segments: image.segments,
    }),
    { stateRoot: image.stateRoot, objects: image.objects },
  );
  assert.throws(() => inspectKnowledgeRuntimeV5({ image: inheritedImage }), /Malformed V5 runtime diagnostics image/i);
});

test('inspectKnowledgeRuntimeV5 and verifyKnowledgeRuntimeDiagnosticsV5 require plain objects with own fields', () => {
  const image = createKnowledgeImageV5({
    objects: [{ kind: 'source', bytes: new TextEncoder().encode('plain'), meta: {} }],
  });
  const valid = inspectKnowledgeRuntimeV5({ image });

  assert.throws(() => inspectKnowledgeRuntimeV5([]), /Malformed V5 runtime diagnostics input/i);
  assert.throws(
    () => inspectKnowledgeRuntimeV5(Object.create({ image })),
    /Malformed V5 runtime diagnostics input/i,
  );

  const inheritedInput = Object.assign(Object.create({ run: null }), { image });
  assert.throws(() => inspectKnowledgeRuntimeV5(inheritedInput), /Malformed V5 runtime diagnostics input/i);
  const nullProtoInput = Object.assign(Object.create(null), { image });
  assert.deepEqual(inspectKnowledgeRuntimeV5(nullProtoInput), valid);

  assert.throws(
    () => verifyKnowledgeRuntimeDiagnosticsV5({ image }, Object.create(valid)),
    /Malformed V5 runtime diagnostics/i,
  );
  assert.throws(
    () => verifyKnowledgeRuntimeDiagnosticsV5({ image }, { ...valid, extra: () => {} }),
    /Malformed V5 runtime diagnostics/i,
  );
  assert.throws(
    () => verifyKnowledgeRuntimeDiagnosticsV5({ image }, { ...valid, queryIndex: undefined }),
    /Malformed V5 runtime diagnostics/i,
  );
  assert.throws(
    () => verifyKnowledgeRuntimeDiagnosticsV5({ image }, []),
    /Malformed V5 runtime diagnostics/i,
  );

  verifyKnowledgeRuntimeDiagnosticsV5({ image }, valid);
});
