import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { DurableKnowledgeSyncReplayStoreV5 } from '../dist/node.js';

const request = (digit) => ({
  requestId: `sha256-${digit.repeat(64)}`,
  expiresAt: 100,
});

test('a full replay store can be opened again with a larger capacity', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-replay-capacity-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'replay.v5');
  const accept = (store, digit) =>
    store.replayCache.acceptVerifiedRequest(request(digit), 5);

  const small = DurableKnowledgeSyncReplayStoreV5.open(path, { maxEntries: 2 });
  accept(small, '1');
  accept(small, '2');
  assert.throws(() => accept(small, '3'), /capacity exhausted/);
  small.close();

  const large = DurableKnowledgeSyncReplayStoreV5.open(path, { maxEntries: 3 });
  assert.equal(large.size, 2);
  assert.throws(() => accept(large, '1'), /replay detected/);
  accept(large, '3');
  assert.throws(() => accept(large, '4'), /capacity exhausted/);
  large.close();

  // The file has the new capacity and all three requests.
  const saved = readFileSync(path);
  const reopened = DurableKnowledgeSyncReplayStoreV5.open(path);
  assert.equal(reopened.snapshot().maxEntries, 3);
  for (const digit of ['1', '2', '3'])
    assert.throws(() => accept(reopened, digit), /replay detected/);
  reopened.close();

  // A smaller capacity could drop requests that must not come in again.
  assert.throws(
    () => DurableKnowledgeSyncReplayStoreV5.open(path, { maxEntries: 2 }),
    {
      message:
        /^V5 durable sync replay capacity mismatch\. The store has the capacity 3: open it with this maxEntries or a larger one\./,
    }
  );
  assert.deepEqual(readdirSync(dir), ['replay.v5']);
  assert.deepEqual(readFileSync(path), saved);
});
