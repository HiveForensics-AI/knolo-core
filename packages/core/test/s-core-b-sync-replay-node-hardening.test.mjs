import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { DurableKnowledgeSyncReplayStoreV5 } from '../dist/node.js';

test('DurableKnowledgeSyncReplayStoreV5 validates path and options before creating locks', () => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-replay-hardening-'));
  try {
    for (const badPath of ['', '   ', 'bad\0path', null, undefined, 123]) {
      assert.throws(() => DurableKnowledgeSyncReplayStoreV5.open(badPath));
    }

    const storePath = join(dir, 'nested', 'replay.v5');
    const strippedError = Object.setPrototypeOf(new Error('x'), null);
    Object.defineProperty(strippedError, Symbol.toStringTag, { value: 'Object' });
    strippedError.maxEntries = 16;

    const argsObj = (function () {
      return arguments;
    })();
    argsObj.maxEntries = 16;

    const { proxy: revokedProxy, revoke } = Proxy.revocable(
      { maxEntries: 16 },
      {}
    );
    revoke();
    const strippedWeakRef = Object.setPrototypeOf(new WeakRef({}), null);
    const strippedRegistry = Object.setPrototypeOf(
      new FinalizationRegistry(() => {}),
      null
    );
    const strippedPromise = Object.setPrototypeOf(Promise.resolve(1), null);
    const rejected = Promise.reject(new Error('silent'));
    Promise.prototype.then.call(
      rejected,
      () => {},
      () => {}
    );
    const strippedRejectedPromise = Object.setPrototypeOf(rejected, null);

    assert.throws(
      () => DurableKnowledgeSyncReplayStoreV5.open(storePath, { maxEntries: 0 }),
      /capacity must be a positive safe integer/
    );
    assert.equal(existsSync(`${storePath}.lock`), false);

    for (const badOpts of [
      null,
      [],
      'opts',
      strippedError,
      argsObj,
      revokedProxy,
      strippedWeakRef,
      strippedRegistry,
      strippedPromise,
      strippedRejectedPromise,
      new Date(),
      new Map(),
      { maxEntries: 0 },
      { maxEntries: -0 },
      { maxEntries: -5 },
      { maxEntries: 1.5 },
      { maxEntries: Number.NaN },
      { maxEntries: Number.POSITIVE_INFINITY },
      { maxEntries: '16' },
    ]) {
      assert.throws(() =>
        DurableKnowledgeSyncReplayStoreV5.open(storePath, badOpts)
      );
      assert.equal(existsSync(`${storePath}.lock`), false);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('DurableKnowledgeSyncReplayStoreV5 reads maxEntries once, ignores inherited maxEntries, and rejects directories', () => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-replay-single-read-'));
  try {
    // Custom prototype object with inherited maxEntries must be rejected.
    const p1 = join(dir, 'inherited.v5');
    const inheritedOpts = Object.assign(Object.create({ maxEntries: 7 }), {});
    assert.throws(() =>
      DurableKnowledgeSyncReplayStoreV5.open(p1, inheritedOpts)
    );
    assert.equal(existsSync(`${p1}.lock`), false);

    // Null-prototype options object is accepted.
    const nullOpts = Object.create(null);
    nullOpts.maxEntries = 12;
    const s1 = DurableKnowledgeSyncReplayStoreV5.open(p1, nullOpts);
    assert.equal(s1.snapshot().maxEntries, 12);
    s1.close();

    // Getter read exactly once (no TOCTOU).
    const p2 = join(dir, 'once.v5');
    let reads = 0;
    const opts = {};
    Object.defineProperty(opts, 'maxEntries', {
      enumerable: true,
      get() {
        reads += 1;
        return reads === 1 ? 8 : 999;
      },
    });
    const s2 = DurableKnowledgeSyncReplayStoreV5.open(p2, opts);
    assert.equal(reads, 1);
    assert.equal(s2.snapshot().maxEntries, 8);
    s2.close();

    // Non-regular file (directory) must fail closed and release lock.
    const dirTarget = join(dir, 'dir-as-file');
    mkdirSync(dirTarget);
    assert.throws(() => DurableKnowledgeSyncReplayStoreV5.open(dirTarget));
    assert.equal(existsSync(`${dirTarget}.lock`), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
