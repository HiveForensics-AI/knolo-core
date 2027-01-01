import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CompositionError,
  createCompositionRecord,
  openComposedSession,
  queryComposedSession,
} from '../dist/composition/index.js';
import { createKnowledgeImageV5 } from '../dist/index.js';

const encoder = new TextEncoder();

function makeImage(label) {
  return createKnowledgeImageV5({
    actor: `snapshot-cycle-test-${label}`,
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(`payload-${label}`),
        meta: { label },
      },
    ],
  });
}

test('openComposedSession rejects cyclic material.members and material.nested with CompositionError instead of RangeError', () => {
  const img = makeImage('cycle');
  const { record } = createCompositionRecord({
    availability: 'material',
    members: [{ alias: 'image', kind: 'v5-image', bytes: img.bytes }],
  });

  // Direct cycle: members map references itself through a member entry's members field.
  const directCycle = {};
  directCycle.image = { members: directCycle };
  assert.throws(
    () => openComposedSession(record, { members: directCycle }),
    (err) => err instanceof CompositionError && err.code === 'COMPOSITION_CYCLE' && !(err instanceof RangeError),
  );

  // Indirect cycle: member entry's members map loops back to the entry.
  const loopEntry = {};
  loopEntry.members = { loop: loopEntry };
  assert.throws(
    () => openComposedSession(record, { members: { image: loopEntry } }),
    (err) => err instanceof CompositionError && err.code === 'COMPOSITION_CYCLE' && !(err instanceof RangeError),
  );

  // Cycle reachable through material.nested entry's members map.
  const nestedCycle = {};
  nestedCycle.members = { self: nestedCycle };
  assert.throws(
    () => openComposedSession(record, { nested: { sub: nestedCycle } }),
    (err) => err instanceof CompositionError && err.code === 'COMPOSITION_CYCLE' && !(err instanceof RangeError),
  );

  // Active snapshot tracking state must recover cleanly after cycle errors.
  const session = openComposedSession(record, { members: { image: { bytes: img.bytes } } });
  assert.equal(session.compositionRoot, record.compositionRoot);
});

test('openComposedSession rejects deeply nested member materials (>32) with CompositionError instead of RangeError', () => {
  const img = makeImage('depth');
  const { record } = createCompositionRecord({
    availability: 'material',
    members: [{ alias: 'image', kind: 'v5-image', bytes: img.bytes }],
  });

  const buildDeepMembers = (depth) => {
    let current = { leaf: { bytes: img.bytes } };
    for (let i = 0; i < depth; i += 1) {
      current = { child: { members: current } };
    }
    return current;
  };

  // Exceeds MAX_MATERIAL_SNAPSHOT_DEPTH (32) by a small margin.
  assert.throws(
    () => openComposedSession(record, { members: buildDeepMembers(35) }),
    (err) => err instanceof CompositionError && err.code === 'COMPOSITION_DEPTH_EXCEEDED' && !(err instanceof RangeError),
  );

  // Extreme nesting that would otherwise overflow the JS call stack with RangeError.
  assert.throws(
    () => openComposedSession(record, { members: buildDeepMembers(15000) }),
    (err) => err instanceof CompositionError && err.code === 'COMPOSITION_DEPTH_EXCEEDED' && !(err instanceof RangeError),
  );

  // Active snapshot tracking state must recover cleanly after depth errors.
  const session = openComposedSession(record, { members: { image: { bytes: img.bytes } } });
  assert.equal(session.compositionRoot, record.compositionRoot);
});

test('openComposedSession allows valid DAG-shared non-cyclic sibling material references', () => {
  const imgA = makeImage('dag-a');
  const imgB = makeImage('dag-b');
  const { record } = createCompositionRecord({
    availability: 'material',
    members: [{ alias: 'image', kind: 'v5-image', bytes: imgA.bytes }],
  });

  const sharedSubMembers = {
    leaf: { bytes: imgB.bytes },
  };
  const sharedLeafMaterial = { bytes: imgA.bytes };

  // Sibling aliases share the exact same sub-members map (non-cyclic DAG) and shared leaf entry.
  const session = openComposedSession(record, {
    members: {
      image: sharedLeafMaterial,
      siblingMirror: sharedLeafMaterial,
      branchLeft: { members: sharedSubMembers },
      branchRight: { members: sharedSubMembers },
    },
  });

  assert.equal(session.compositionRoot, record.compositionRoot);
  assert.notEqual(session.material.branchLeft.members, session.material.branchRight.members);
  assert.deepEqual(
    session.material.branchLeft.members.leaf.bytes,
    imgB.bytes,
  );
  assert.deepEqual(
    session.material.branchRight.members.leaf.bytes,
    imgB.bytes,
  );

  const queried = queryComposedSession(session, { eql: 'FROM chunk LIMIT 5' });
  assert.equal(queried.results.length, 1);
  assert.equal(queried.results[0].status, 'queried');
  assert.equal(queried.results[0].hits.length, 1);
  assert.equal(queried.results[0].hits[0].objectId, imgA.objects[0].id);
});
