import assert from 'node:assert/strict';
import { mkdtemp, rm, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { Effect, Stream } from 'effect';
import { fixture } from './fixture.mjs';
import { Knolo, knoloLayer } from './knolo.mjs';

const identity = { agentId: 'desk', runId: 'example' };

async function setup(t) {
  const root = await mkdtemp(join(tmpdir(), 'knolo-effect-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return fixture(root);
}

function run(config, work, who = identity) {
  const program = Effect.gen(function* () {
    const kit = yield* Knolo;
    return yield* work(kit);
  });
  return Effect.runPromise(Effect.provide(program, knoloLayer(config, who)));
}

// Go through Effect AI decoding, stream handling and result encoding.
function call(kit, name, params, expectedError) {
  return Effect.gen(function* () {
    const stream = yield* kit.handle(name, params);
    const rows = yield* Stream.runCollect(stream);
    assert.equal(rows.length, 1);
    const [final] = rows;
    assert.equal(final.preliminary, false);
    assert.equal(final.isFailure, Boolean(expectedError));
    assert.deepEqual(final.encodedResult, final.result);
    if (expectedError) {
      assert.deepEqual(final.result, { code: expectedError });
    }
    return final.result;
  });
}

function search(kit, imageId, query = 'drill pickup') {
  return call(kit, 'knolo_search', { imageId, query });
}

test('the same words at two branches produce two independently replayable readings', async (t) => {
  const config = await setup(t);
  await run(config, function* (kit) {
    const [west, east] = yield* Effect.all(
      [search(kit, 'west'), search(kit, 'east')],
      { concurrency: 2 }
    );
    assert.notEqual(west.receiptId, east.receiptId);
    assert.notEqual(west.stateRoot, east.stateRoot);
    for (const [receipt, branch, label] of [
      [east, 'east', '동쪽 창구 E7'],
      [west, 'west', '서쪽 창구 W3'],
    ]) {
      const { receiptId, stateRoot } = receipt;
      assert.equal(receipt.match, 'all');
      assert.equal(receipt.hits.length, 1);
      assert.match(receiptId, /^qr_[0-9a-f]{24}$/);
      const item = yield* call(kit, 'knolo_get', { receiptId, slot: 0 });
      assert.equal(item.content, 'Drill pickup · ' + label);
      assert.equal(item.objectId, receipt.hits[0].objectId);
      assert.equal(item.end - item.start, Buffer.byteLength(item.content));
      assert.deepEqual(yield* call(kit, 'knolo_verify', { receiptId }), {
        imageId: branch,
        stateRoot,
        receiptId,
        valid: true,
        match: 'all',
      });
    }
  });
});

test('the caller comes from the host and a query grant does not grant a read', async (t) => {
  const config = await setup(t);
  await run(config, function* (kit) {
    const status = yield* call(kit, 'knolo_status', {});
    assert.deepEqual(status.map((s) => s.imageId).sort(), [
      'east',
      'index',
      'west',
    ]);
    yield* call(
      kit,
      'knolo_search',
      { imageId: 'depot', query: 'drill pickup', agentId: 'clerk' },
      'ACCESS_DENIED'
    );
    const index = yield* search(kit, 'index');
    assert.equal(index.hits.length, 1);
    assert(!JSON.stringify(index).includes('catalog only'));
    yield* call(
      kit,
      'knolo_get',
      { receiptId: index.receiptId, slot: 0 },
      'ACCESS_DENIED'
    );
    const visible = yield* search(kit, 'west');
    const item = yield* call(kit, 'knolo_get', {
      receiptId: visible.receiptId,
      slot: 0,
      imageId: 'east',
      objectId: 'ignored',
      end: 1,
    });
    assert.equal(item.content, 'Drill pickup · 서쪽 창구 W3');
  });
});

test('partial and empty results keep their match mode and the empty receipt replays', async (t) => {
  const config = await setup(t);
  await run(config, function* (kit) {
    const partial = yield* search(kit, 'west', 'drill pencils');
    assert.equal(partial.match, 'partial');
    const miss = yield* search(kit, 'west', 'pencils');
    assert.equal(miss.match, 'none');
    assert.deepEqual(miss.hits, []);
    const receiptId = miss.receiptId;
    const check = yield* call(kit, 'knolo_verify', { receiptId });
    assert.equal(check.valid, true);
    assert.equal(check.match, 'none');
    yield* call(kit, 'knolo_get', { receiptId, slot: 0 }, 'UNKNOWN_SLOT');
  });
});

test('two scopes with identical identity and audit storage cannot share slots', async (t) => {
  const config = await setup(t);
  const [kit, receiptId] = await run(config, function* (kit) {
    const hit = yield* search(kit, 'west');
    return [kit, hit.receiptId];
  });
  await run(config, function* (other) {
    yield* call(other, 'knolo_get', { receiptId, slot: 0 }, 'UNKNOWN_RECEIPT');
    yield* call(other, 'knolo_verify', { receiptId }, 'UNKNOWN_RECEIPT');
  });
  await Effect.runPromise(
    call(kit, 'knolo_get', { receiptId, slot: 0 }, 'RUN_CLOSED')
  );
});

test('eviction is bounded by completed searches, including misses', async (t) => {
  const config = await setup(t);
  await run(config, function* (kit) {
    const first = yield* search(kit, 'east');
    for (let i = 0; i < 15; i++) yield* search(kit, 'west', 'pencils');
    const ref = { receiptId: first.receiptId };
    yield* call(kit, 'knolo_verify', ref);
    yield* search(kit, 'east');
    yield* call(kit, 'knolo_verify', ref, 'UNKNOWN_RECEIPT');
  });
});

test('a missing record cannot release text or report successful replay', async (t) => {
  const config = await setup(t);
  await run(config, function* (kit) {
    const { receiptId } = yield* search(kit, 'west');
    yield* Effect.promise(() => unlink(join(config.auditDir, receiptId + '.json')));
    yield* call(kit, 'knolo_get', { receiptId, slot: 0 }, 'NOT_FOUND');
    yield* call(kit, 'knolo_verify', { receiptId }, 'NOT_FOUND');
  });
});

test('a failed receipt write never yields a result', async (t) => {
  const config = await setup(t);
  await run({ ...config, maxAuditBytes: 1 }, function* (kit) {
    yield* call(
      kit,
      'knolo_search',
      { imageId: 'east', query: 'drill' },
      'AUDIT_UNAVAILABLE'
    );
  });
});

test('changing the source configuration cannot change a bound run', async (t) => {
  const config = await setup(t);
  const who = { ...identity };
  const layer = knoloLayer(config, who);
  who.agentId = 'clerk';
  config.mounts.length = 0;
  const task = Effect.gen(function* () {
    const kit = yield* Knolo;
    const west = yield* search(kit, 'west');
    assert.equal(west.hits.length, 1);
    yield* call(
      kit,
      'knolo_search',
      { imageId: 'depot', query: 'drill' },
      'ACCESS_DENIED'
    );
  });
  await Effect.runPromise(Effect.provide(task, layer));
});
