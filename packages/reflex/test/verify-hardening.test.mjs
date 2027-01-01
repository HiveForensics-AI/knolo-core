import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { createKnowledgeImageV5, openKnowledgeImageV5 } from '@knolo/core';
import { buildReflexImageV1, verifyReflexImageV1 } from '../dist/index.js';

function buildSampleReflexBytes() {
  const built = buildReflexImageV1({
    namespace: 'support',
    atoms: [],
    bundles: [],
  });
  return built.image.bytes;
}

function detachBuffer(bytes) {
  const ab = bytes.slice().buffer;
  const view = new Uint8Array(ab);
  structuredClone(ab, { transfer: [ab] });
  return { ab, view };
}

test('verifyReflexImageV1 rejects detached ArrayBuffer and detached-buffer Uint8Array cleanly', () => {
  const validBytes = buildSampleReflexBytes();
  const { ab, view } = detachBuffer(validBytes);

  assert.throws(
    () => verifyReflexImageV1(ab),
    /Reflex image input must be a Uint8Array or ArrayBuffer/
  );
  assert.throws(
    () => verifyReflexImageV1(view),
    /Reflex image input must be a Uint8Array or ArrayBuffer/
  );

  // Cross-realm non-detached Uint8Array and ArrayBuffer remain accepted.
  const crossRealmBytes = vm.runInNewContext('new Uint8Array(src)', {
    src: validBytes,
  });
  assert.equal(verifyReflexImageV1(crossRealmBytes).valid, true);
  assert.equal(verifyReflexImageV1(crossRealmBytes.buffer).valid, true);
});

test('verifyReflexImageV1 rejects unknown own limit keys and non-plain built-in limits objects', () => {
  const validBytes = buildSampleReflexBytes();

  assert.throws(
    () => verifyReflexImageV1(validBytes, { maxObject: 0 }),
    /Unknown Reflex verification limit: maxObject/
  );
  assert.throws(
    () => verifyReflexImageV1(validBytes, { maxBytes: 1 }),
    /Unknown Reflex verification limit: maxBytes/
  );

  for (const badLimits of [
    new Date(),
    new Map(),
    new Set(),
    /abc/,
    new Error('x'),
    new Uint8Array(4),
    new ArrayBuffer(4),
  ]) {
    assert.throws(
      () => verifyReflexImageV1(validBytes, badLimits),
      /Invalid Reflex verification limits/
    );
  }

  // Inherited limit properties are still ignored without throwing.
  const inherited = Object.create({ maxObjects: 0, maxAtoms: -1 });
  assert.equal(verifyReflexImageV1(validBytes, inherited).valid, true);
});

test('verifyReflexImageV1 rejects blank or non-string reflex_namespace metadata on the manifest object', () => {
  const validBytes = buildSampleReflexBytes();
  const baseImage = openKnowledgeImageV5(validBytes).materialize();

  for (const badNamespace of ['', '   ', 123, null]) {
    const tampered = createKnowledgeImageV5({
      objects: baseImage.objects.map((object) =>
        object.meta?.reflex_role === 'manifest'
          ? {
              kind: object.kind,
              bytes: object.bytes,
              meta: { ...object.meta, reflex_namespace: badNamespace },
            }
          : {
              kind: object.kind,
              bytes: object.bytes,
              meta: object.meta,
            }
      ),
    });
    assert.throws(
      () => verifyReflexImageV1(tampered.bytes),
      /Reflex manifest namespace metadata is invalid/
    );
  }
});
