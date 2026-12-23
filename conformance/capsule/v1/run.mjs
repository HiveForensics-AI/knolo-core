import assert from 'node:assert/strict';
import { readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createKnowledgeCapsuleV1,
  createKnowledgeImageV5,
  decodeKnowledgeCapsuleV1,
  encodeKnowledgeCapsuleV1,
  knowledgeObjectIdV1,
  verifyKnowledgeCapsuleV1,
} from '../../../packages/core/dist/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));

export async function runCapsuleConformance() {
  const done = new Set();
  function finish(name) {
    assert.equal(done.has(name), false, `duplicate conformance case: ${name}`);
    done.add(name);
  }

  const image = createKnowledgeImageV5({
    objects: [
      { kind: 'metadata', bytes: new TextEncoder().encode('alpha'), meta: {} },
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('beta'),
        meta: { label: 'b' },
      },
    ],
  });
  const selected = image.objects[1];
  assert.equal(
    knowledgeObjectIdV1({
      kind: selected.kind,
      bytes: selected.bytes,
      meta: selected.meta,
    }),
    selected.id
  );
  const capsule = createKnowledgeCapsuleV1({
    image,
    objectIds: [selected.id],
  });
  const encoded = encodeKnowledgeCapsuleV1(capsule);
  const decoded = decodeKnowledgeCapsuleV1(encoded);
  assert.deepEqual(
    encodeKnowledgeCapsuleV1(decoded),
    encoded,
    'capsule encode/decode must round-trip deterministically'
  );
  assert.equal(
    verifyKnowledgeCapsuleV1(decoded, image.stateRoot).stateRoot,
    image.stateRoot
  );
  assert.equal(decoded.objects.length, 1);
  assert.deepEqual(
    decoded.objectIds,
    image.objects.map((object) => object.id)
  );
  finish('valid-capsule');

  const swapped = {
    ...decoded,
    objects: decoded.objects.map((object) => ({
      ...object,
      bytes: new TextEncoder().encode('swapped'),
    })),
  };
  assert.throws(
    () => verifyKnowledgeCapsuleV1(swapped, image.stateRoot),
    /object id mismatch/
  );
  finish('swapped-object-body');

  const shortened = { ...decoded, objectIds: [selected.id] };
  assert.throws(
    () => verifyKnowledgeCapsuleV1(shortened, image.stateRoot),
    /object root mismatch/
  );
  finish('object-root-mismatch');

  const mutated = {
    ...decoded,
    commit: {
      ...decoded.commit,
      eventRoot: `sha256-${'11'.repeat(32)}`,
    },
  };
  assert.throws(
    () => verifyKnowledgeCapsuleV1(mutated, image.stateRoot),
    /state root mismatch/
  );
  finish('state-root-mismatch');

  const expectedText = new TextDecoder('utf-8', { fatal: true }).decode(
    readFileSync(path.join(here, 'expected.json'))
  );
  const expected = JSON.parse(expectedText);
  assert.ok(
    expected && typeof expected === 'object' && Array.isArray(expected.cases),
    'expected.json must define a cases array'
  );
  const expectedUnique = new Set(expected.cases);
  assert.equal(
    expectedUnique.size,
    expected.cases.length,
    'expected.json cases must not contain duplicates'
  );
  const sortedDone = [...done].sort();
  assert.deepEqual(sortedDone, [...expected.cases].sort());
  return { cases: sortedDone, stateRoot: image.stateRoot };
}

function isDirectEntrypoint() {
  if (!process.argv[1]) return false;
  const selfPath = fileURLToPath(import.meta.url);
  try {
    return realpathSync(process.argv[1]) === realpathSync(selfPath);
  } catch {
    return path.resolve(process.argv[1]) === selfPath;
  }
}

if (isDirectEntrypoint()) {
  runCapsuleConformance().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
