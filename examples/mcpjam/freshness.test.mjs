import assert from 'node:assert/strict';
import test from 'node:test';
import { demo, withHandbook } from './demo.mjs';
import { assess, lookup } from './freshness.mjs';

test('the same connection sees fresh, valid-but-stale, then rebuilt evidence', async () => {
  const [first, edited, last] = await demo();
  assert.equal(first.shown, 'Badge collection is in Hall A.');
  assert.equal(first.valid, true);
  assert.equal(first.stale, false);
  assert.equal(edited.root, first.root);
  assert.equal(edited.valid, true);
  assert.equal(edited.stale, true);
  assert.equal(edited.indexed, first.shown);
  assert.equal(edited.decision, 'stale');
  assert.equal(edited.shown, null);
  assert.notEqual(last.root, first.root);
  assert.equal(last.stale, false);
  assert.equal(last.valid, true);
  assert.equal(last.shown, 'Badge collection is in Room B12.');
});

const mount = {
  imageId: 'files',
  status: 'ready',
  stateRoot: 'a',
  stale: false,
};
const verified = {
  imageId: 'files',
  valid: true,
  stateRoot: 'a',
  stale: false,
};

test('a missing freshness signal on either side means unknown', () => {
  assert.equal(assess({ ...mount, stale: undefined }, verified), 'unknown');
  assert.equal(assess(mount, { ...verified, stale: undefined }), 'unknown');
  assert.equal(assess(mount, { ...verified, stale: true }), 'stale');
});

test('different snapshots, missing mounts and invalid results cannot be current', () => {
  assert.equal(assess(mount, { ...verified, stateRoot: 'b' }), 'changed');
  assert.equal(assess(mount, { ...verified, imageId: 'skills' }), 'changed');
  assert.equal(assess(undefined, verified), 'unavailable');
  assert.equal(assess(mount, { ...verified, valid: false }), 'unavailable');
});

test('empty search is distinct from an absent mount or an outdated source', async () => {
  await withHandbook(async ({ manager, edit }) => {
    assert.deepEqual(await lookup(manager, 'event', 'files', 'unicorn'), {
      decision: 'no-hit',
    });
    assert.deepEqual(await lookup(manager, 'event', 'skills', 'badge'), {
      decision: 'unavailable',
    });
    const result = await lookup(manager, 'event', 'files', 'badge');
    assert.match(result.receiptId, /^qr_/);
    assert.equal(result.decision, 'current');
    await edit('Main lobby');
    assert.deepEqual(await lookup(manager, 'event', 'files', 'badge'), {
      decision: 'stale',
    });
  });
});

test('a source edit after the read suppresses the old answer', async () => {
  await withHandbook(async ({ manager, edit }) => {
    const observed = [];
    const duringRead = {
      async executeTool(server, tool, args) {
        observed.push(tool);
        const response = await manager.executeTool(server, tool, args);
        if (tool === 'knolo_get') await edit('East wing');
        return response;
      },
    };
    const outcome = await lookup(duringRead, 'event', 'files', 'badge');
    assert.deepEqual(outcome, { decision: 'stale' });
    assert.deepEqual(observed, [
      'knolo_status',
      'knolo_verify',
      'knolo_search',
      'knolo_get',
      'knolo_verify',
    ]);
  });
});

test('an untracked real mount is unknown even though its image verifies', async () => {
  await withHandbook(
    async ({ manager }) => {
      const result = await lookup(manager, 'event', 'files', 'badge');
      assert.deepEqual(result, { decision: 'unknown' });
    },
    { tracked: false }
  );
});

test('a rebuild after the read requires a new lookup on the new snapshot', async () => {
  await withHandbook(async ({ manager, edit, rebuild }) => {
    const duringRebuild = {
      async executeTool(...args) {
        const response = await manager.executeTool(...args);
        if (args[1] === 'knolo_get') {
          await edit('Studio C');
          await rebuild();
        }
        return response;
      },
    };
    assert.deepEqual(await lookup(duringRebuild, 'event', 'files', 'badge'), {
      decision: 'changed',
    });
    const fresh = await lookup(manager, 'event', 'files', 'badge');
    assert.match(fresh.content, /Studio C/);
  });
});
