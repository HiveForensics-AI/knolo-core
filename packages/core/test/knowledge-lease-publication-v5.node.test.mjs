import assert from 'node:assert/strict';
import fs, {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  DurableKnowledgeWriterLeaseV5,
  recoverStaleWriterLeaseV5,
} from '../dist/node.js';

// Windows refuses symlink() with EPERM unless Developer Mode is on or the
// process is elevated. These tests force the hard-link publication path so
// the same guarantees are checked on every platform, and check that `auto`
// still yields a working lease wherever the host allows only one of the two.

function workspace() {
  const directory = mkdtempSync(join(tmpdir(), 'knolo-v5-lease-link-'));
  return { directory, leasePath: join(directory, 'knowledge.v5.lock') };
}

function records(directory) {
  return readdirSync(directory).filter((name) => name.endsWith('.record'));
}

function withCleanup(directory, leases, body) {
  try {
    body();
  } finally {
    for (const lease of leases) {
      try {
        lease.release();
      } catch {
        // Ownership was lost; release() still closes the record handle.
      }
    }
    rmSync(directory, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 50,
    });
  }
}

test('hard-link leases publish a regular file, exclude a second writer and clean up on release', () => {
  const { directory, leasePath } = workspace();
  const held = [];
  withCleanup(directory, held, () => {
    let now = 10;
    const first = DurableKnowledgeWriterLeaseV5.acquire(leasePath, {
      ownerId: 'a',
      token: 'ta',
      ttlMs: 50,
      now: () => now,
      publication: 'hardlink',
    });
    held.push(first);
    assert.equal(lstatSync(leasePath).isSymbolicLink(), false);
    assert.deepEqual(
      JSON.parse(readFileSync(leasePath, 'utf8')),
      first.snapshot()
    );

    assert.throws(
      () =>
        DurableKnowledgeWriterLeaseV5.acquire(leasePath, {
          ownerId: 'b',
          token: 'tb',
          ttlMs: 50,
          now: () => now,
          publication: 'hardlink',
        }),
      /already held by a/
    );
    assert.equal(
      records(directory).length,
      1,
      'a refused writer leaves nothing behind'
    );

    now = 30;
    assert.equal(first.renew().expiresAt, 80);
    assert.deepEqual(
      JSON.parse(readFileSync(leasePath, 'utf8')),
      first.snapshot()
    );

    first.release();
    assert.equal(existsSync(leasePath), false);
    assert.deepEqual(records(directory), []);
  });
});

test('hard-link leases fence a stale owner and recovery removes its orphaned record', () => {
  const { directory, leasePath } = workspace();
  const held = [];
  withCleanup(directory, held, () => {
    let now = 0;
    const stale = DurableKnowledgeWriterLeaseV5.acquire(leasePath, {
      ownerId: 'stale',
      token: 'ts',
      ttlMs: 10,
      now: () => now,
      publication: 'hardlink',
    });
    held.push(stale);

    now = 5;
    assert.throws(
      () => recoverStaleWriterLeaseV5(leasePath, () => now),
      /still active/
    );

    now = 11;
    assert.throws(
      () =>
        DurableKnowledgeWriterLeaseV5.acquire(leasePath, {
          ownerId: 'next',
          token: 'tn',
          ttlMs: 100,
          now: () => now,
          publication: 'hardlink',
        }),
      /expired and requires explicit recovery/
    );
    assert.equal(
      recoverStaleWriterLeaseV5(leasePath, () => now),
      true
    );
    assert.deepEqual(
      records(directory),
      [],
      'recovery removes the stale record'
    );

    const successor = DurableKnowledgeWriterLeaseV5.acquire(leasePath, {
      ownerId: 'successor',
      token: 'tsu',
      ttlMs: 100,
      now: () => now,
      publication: 'hardlink',
    });
    held.push(successor);

    assert.throws(() => stale.assertActive(), /ownership was lost/);
    assert.throws(() => stale.renew(), /ownership was lost/);
    assert.deepEqual(
      JSON.parse(readFileSync(leasePath, 'utf8')),
      successor.snapshot(),
      'the old owner cannot overwrite the successor'
    );
    assert.throws(() => stale.release(), /ownership was lost/);
    assert.equal(
      existsSync(leasePath),
      true,
      'a lost lease does not delete the successor'
    );

    successor.release();
    assert.deepEqual(records(directory), []);
  });
});

test('recoverStaleWriterLeaseV5 can recover with acquire({ recoverStale }) over a hard-linked lease', () => {
  const { directory, leasePath } = workspace();
  const held = [];
  withCleanup(directory, held, () => {
    let now = 0;
    held.push(
      DurableKnowledgeWriterLeaseV5.acquire(leasePath, {
        ttlMs: 5,
        token: 'one',
        now: () => now,
        publication: 'hardlink',
      })
    );
    now = 6;
    const recovered = DurableKnowledgeWriterLeaseV5.acquire(leasePath, {
      ttlMs: 5,
      token: 'two',
      now: () => now,
      recoverStale: true,
      publication: 'hardlink',
    });
    held.push(recovered);
    assert.equal(
      readdirSync(directory).filter((n) => n.endsWith('.record')).length,
      1
    );
    assert.equal(recovered.snapshot().token, 'two');
  });
});

// Other processes own these leases in real use, so a lease can change hands
// between two file system calls of one acquire. `afterRefusal` and `beforeRetry`
// run at those points, once each, while `run` acquires the lease.
function withLeaseChanges({ beforeRetry, afterRefusal }, run) {
  const { linkSync } = fs;
  let refused = 0;
  let nested = false;
  const change = (step) => {
    nested = true;
    try {
      step?.();
    } finally {
      nested = false;
    }
  };
  fs.linkSync = (from, to) => {
    if (nested) return linkSync(from, to);
    if (refused === 1) change(beforeRetry);
    try {
      return linkSync(from, to);
    } catch (error) {
      refused += 1;
      if (refused === 1) change(afterRefusal);
      throw error;
    }
  };
  syncBuiltinESMExports();
  try {
    run();
  } finally {
    fs.linkSync = linkSync;
    syncBuiltinESMExports();
  }
}

test('a writer takes the lease when its holder releases it right after the refusal', () => {
  const { directory, leasePath } = workspace();
  const held = [];
  const acquire = (ownerId, options) => {
    const lease = DurableKnowledgeWriterLeaseV5.acquire(leasePath, {
      ownerId,
      ttlMs: 50,
      now: () => 10,
      publication: 'hardlink',
      ...options,
    });
    held.push(lease);
    return lease;
  };
  withCleanup(directory, held, () => {
    const first = acquire('a');
    withLeaseChanges({ afterRefusal: () => first.release() }, () => {
      assert.equal(acquire('b').snapshot().ownerId, 'b');
    });
    assert.equal(records(directory).length, 1);

    // A third writer may take the released path first.
    for (const [options, message] of [
      [{}, /already held by c/],
      [{ recoverStale: true }, /still active until 60/],
    ]) {
      const holder = held.at(-1);
      withLeaseChanges(
        {
          afterRefusal: () => holder.release(),
          beforeRetry: () => acquire('c'),
        },
        () => assert.throws(() => acquire('d', options), message)
      );
      assert.equal(records(directory).length, 1);
    }
  });
});

test('auto publication produces a working lease whichever link type the host allows', () => {
  const { directory, leasePath } = workspace();
  const held = [];
  withCleanup(directory, held, () => {
    let now = 1;
    const lease = DurableKnowledgeWriterLeaseV5.acquire(leasePath, {
      ttlMs: 20,
      now: () => now,
    });
    held.push(lease);
    now = 5;
    assert.equal(lease.renew().expiresAt, 25);
    assert.throws(
      () =>
        DurableKnowledgeWriterLeaseV5.acquire(leasePath, {
          ttlMs: 20,
          now: () => now,
        }),
      /already held/
    );
    lease.release();
    assert.deepEqual(records(directory), []);
  });
});

test('publication: "symlink" never falls back and rejects an unknown mode only through the type system', () => {
  const { directory, leasePath } = workspace();
  const held = [];
  withCleanup(directory, held, () => {
    try {
      const lease = DurableKnowledgeWriterLeaseV5.acquire(leasePath, {
        ttlMs: 20,
        publication: 'symlink',
      });
      held.push(lease);
      assert.equal(lstatSync(leasePath).isSymbolicLink(), true);
    } catch (error) {
      // Hosts that refuse symlinks must surface the failure, not hide it.
      assert.match(
        error.code,
        /^(EPERM|EACCES|ENOSYS|ENOTSUP|EOPNOTSUPP|UNKNOWN)$/
      );
      assert.deepEqual(records(directory), []);
    }
  });
});

test('acquire rejects lease tokens containing path separators or NUL bytes before creating files', () => {
  const parent = mkdtempSync(join(tmpdir(), 'knolo-v5-lease-tok-'));
  const subdir = join(parent, 'sub');
  mkdirSync(subdir);
  const leasePath = join(subdir, 'knowledge.v5.lock');
  try {
    for (const badToken of [
      '/../../escaped',
      'nested/token',
      'nested\\token',
      'bad\0tok',
      '',
    ]) {
      assert.throws(
        () =>
          DurableKnowledgeWriterLeaseV5.acquire(leasePath, {
            ownerId: 'a',
            token: badToken,
            ttlMs: 50,
          }),
        /token/i
      );
    }
    assert.equal(existsSync(join(parent, 'escaped.record')), false);
    assert.equal(existsSync(leasePath), false);
    assert.deepEqual(records(subdir), []);
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test('a lease record with invalid UTF-8 fails closed instead of decoding to U+FFFD', () => {
  const { directory, leasePath } = workspace();
  const held = [];
  withCleanup(directory, held, () => {
    const lease = DurableKnowledgeWriterLeaseV5.acquire(leasePath, {
      ownerId: 'owner',
      token: 'tok',
      ttlMs: 10,
      now: () => 0,
      publication: 'hardlink',
    });
    held.push(lease);
    const [recordName] = records(directory);
    const recordPath = join(directory, recordName);
    const raw = readFileSync(recordPath);
    // Corrupt only the ownerId value: a lenient decode would yield a valid
    // JSON record with U+FFFD in it, a fatal decode must throw.
    const marker = Buffer.from('"ownerId":"');
    const at = raw.indexOf(marker) + marker.length;
    assert.notEqual(at, marker.length - 1);
    const corrupted = Buffer.from(raw);
    corrupted.set([0xff, 0xfe, 0xfd, 0xfc, 0xfb], at);
    writeFileSync(recordPath, corrupted);
    assert.throws(
      () => recoverStaleWriterLeaseV5(leasePath, () => 11),
      /UTF-8|encoded data/i
    );
  });
});
