import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createCompositionRecord,
  verifyCompositionRecord,
} from '../dist/composition/index.js';

function fakeDigest(n) {
  return `sha256-${n.toString(16).padStart(64, '0')}`;
}

function makeLeaf(salt) {
  return createCompositionRecord({
    availability: 'digest',
    members: [
      {
        alias: `leaf-${salt}`,
        kind: 'v5-image',
        stateRoot: fakeDigest(salt * 10 + 1),
        objectRoot: fakeDigest(salt * 10 + 2),
        commitDigest: fakeDigest(salt * 10 + 3),
        sha256: fakeDigest(salt * 10 + 4),
      },
    ],
  }).record;
}

function makeParent(children, salt) {
  const members = children.map((child, idx) => ({
    alias: child.alias ?? `c-${idx}`,
    kind: 'composition',
    compositionRoot: child.record.compositionRoot,
  }));
  if (salt !== undefined) {
    members.push({
      alias: `tag-${salt}`,
      kind: 'v5-image',
      stateRoot: fakeDigest(salt * 10 + 1),
      objectRoot: fakeDigest(salt * 10 + 2),
      commitDigest: fakeDigest(salt * 10 + 3),
      sha256: fakeDigest(salt * 10 + 4),
    });
  }
  return createCompositionRecord({
    availability: 'digest',
    members,
  }).record;
}

test('verifyCompositionRecord memoizes shared options.nested subtrees on a 22-record depth-6 branching-4 diamond DAG', () => {
  const nested = Object.create(null);
  const reads = new Map();
  // Counts how often a record is opened, which does not depend on the machine.
  const supply = (record) => {
    reads.set(record.compositionRoot, 0);
    nested[record.compositionRoot] = {
      get record() {
        reads.set(
          record.compositionRoot,
          reads.get(record.compositionRoot) + 1
        );
        return record;
      },
    };
  };
  const leaf = makeLeaf(1);
  supply(leaf);

  let prevLayer = [leaf];
  let salt = 100;
  for (let layer = 5; layer >= 1; layer -= 1) {
    const curLayer = [];
    for (let i = 0; i < 4; i += 1) {
      salt += 1;
      const rec = makeParent(
        prevLayer.map((child, idx) => ({ alias: `c-${layer}-${idx}`, record: child })),
        salt,
      );
      supply(rec);
      curLayer.push(rec);
    }
    prevLayer = curLayer;
  }

  const root = makeParent(
    prevLayer.map((child, idx) => ({ alias: `root-${idx}`, record: child })),
  );

  assert.equal(1 + Object.keys(nested).length, 22);

  const verdict = verifyCompositionRecord(root, { nested });

  assert.equal(verdict.ok, true);
  assert.equal(verdict.members.length, 4);
  for (const m of verdict.members) {
    assert.equal(m.status, 'material');
  }
  assert.deepEqual([...reads.values()], Array(21).fill(1));
});

test('verifyCompositionRecord enforces COMPOSITION_DEPTH_EXCEEDED when a memoized shared subtree is referenced at deeper depth', () => {
  const nested = Object.create(null);

  // Build shared subtree S of height 2: S -> L
  const leaf = makeLeaf(200);
  nested[leaf.compositionRoot] = { record: leaf };
  const shared = makeParent([{ alias: 'leaf', record: leaf }], 201);
  nested[shared.compositionRoot] = { record: shared };

  // Build a chain of 5 records above shared: C5 -> C4 -> C3 -> C2 -> C1 -> shared (height 2)
  // C1 has height 3, C2 height 4, C3 height 5, C4 height 6, C5 height 7.
  // Root has two members:
  //   'a-shallow' -> shared (visited first! next.length=1, cachedHeight=2 => 3 <= 8, memoized with height=2)
  //   'b-deep'    -> C5 (total chain Root -> C5 -> C4 -> C3 -> C2 -> C1 -> shared -> leaf = 8 nodes => exact max depth)
  let chain = shared;
  for (let i = 1; i <= 5; i += 1) {
    chain = makeParent([{ alias: `step-${i}`, record: chain }], 300 + i);
    nested[chain.compositionRoot] = { record: chain };
  }

  // Exact boundary: 8 nodes deep (Root + 5 chain + shared + leaf = 8) must succeed.
  const exactRoot = makeParent([
    { alias: 'a-shallow', record: shared },
    { alias: 'b-deep', record: chain },
  ]);
  const okVerdict = verifyCompositionRecord(exactRoot, { nested });
  assert.equal(okVerdict.ok, true);

  // One level deeper: 9 nodes deep (Root + 6 chain + shared + leaf = 9) must fail with COMPOSITION_DEPTH_EXCEEDED
  // even though 'a-shallow' verified and memoized `shared` first.
  const deeperChain = makeParent([{ alias: 'step-6', record: chain }], 306);
  nested[deeperChain.compositionRoot] = { record: deeperChain };
  const tooDeepRoot = makeParent([
    { alias: 'a-shallow', record: shared },
    { alias: 'b-deep', record: deeperChain },
  ]);
  const failVerdict = verifyCompositionRecord(tooDeepRoot, { nested });
  assert.equal(failVerdict.ok, false);
  assert.equal(failVerdict.code, 'COMPOSITION_DEPTH_EXCEEDED');
  assert.equal(failVerdict.path, 'members');
});

test('verifyCompositionRecord preserves COMPOSITION_CYCLE detection with options.nested memoization', () => {
  const leaf = makeLeaf(400);

  // Direct cycle: root references leaf.compositionRoot, but options.nested maps it back to root
  const directRoot = makeParent([{ alias: 'loop', record: leaf }], 401);
  const directCycle = verifyCompositionRecord(directRoot, {
    nested: {
      [leaf.compositionRoot]: { record: directRoot },
    },
  });
  assert.equal(directCycle.ok, false);
  assert.equal(directCycle.code, 'COMPOSITION_CYCLE');
  assert.equal(directCycle.path, 'loop');

  // Multi-hop cycle alongside a memoized acyclic branch:
  // root -> a-shared (acyclic leaf, verified & memoized first)
  // root -> b-mid -> loop (mapped back to root in options.nested)
  const shared = makeLeaf(402);
  const mid = makeParent(
    [
      { alias: 'a-shared', record: shared },
      { alias: 'loop', record: leaf },
    ],
    403,
  );
  const multiHopRoot = makeParent([
    { alias: 'a-shared', record: shared },
    { alias: 'b-mid', record: mid },
  ]);
  const multiHopCycle = verifyCompositionRecord(multiHopRoot, {
    nested: {
      [shared.compositionRoot]: { record: shared },
      [mid.compositionRoot]: { record: mid },
      [leaf.compositionRoot]: { record: multiHopRoot },
    },
  });
  assert.equal(multiHopCycle.ok, false);
  assert.equal(multiHopCycle.code, 'COMPOSITION_CYCLE');
  assert.equal(multiHopCycle.path, 'loop');
});
