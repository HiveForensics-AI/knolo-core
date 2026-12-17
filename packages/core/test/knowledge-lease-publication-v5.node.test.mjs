import assert from 'node:assert/strict';
import {
  existsSync,
  lstatSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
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

test('long lease paths retain short records and recover hard-linked orphan records', () => {
  const { directory } = workspace();
  const held = [];
  const imageName = `${'k'.repeat(240)}.v5`;
  const leasePath = join(directory, `${imageName}.lock`);
  withCleanup(directory, held, () => {
    let now = 10;
    const first = DurableKnowledgeWriterLeaseV5.acquire(leasePath, {
      ownerId: 'first',
      token: 'one',
      ttlMs: 20,
      now: () => now,
      publication: 'hardlink',
    });
    held.push(first);
    const firstRecord = records(directory);
    assert.equal(firstRecord.length, 1);
    assert.ok(Buffer.byteLength(firstRecord[0]) < 128);
    assert.throws(
      () =>
        DurableKnowledgeWriterLeaseV5.acquire(leasePath, {
          ownerId: 'second',
          token: 'two',
          ttlMs: 20,
          now: () => now,
          publication: 'hardlink',
        }),
      /already held/
    );
    now = 31;
    assert.equal(recoverStaleWriterLeaseV5(leasePath, () => now), true);
    assert.deepEqual(records(directory), []);
    const successor = DurableKnowledgeWriterLeaseV5.acquire(leasePath, {
      ownerId: 'successor',
      token: 'three',
      ttlMs: 20,
      now: () => now,
      publication: 'hardlink',
    });
    held.push(successor);
    assert.throws(() => first.assertActive(), /ownership was lost/);
  });
});

test('short-name recovery removes a legacy hard-linked record', () => {
  const { directory, leasePath } = workspace();
  const held = [];
  withCleanup(directory, held, () => {
    const oldPath = `${leasePath}.${process.pid}.legacy.record`;
    const record = {
      version: 1,
      ownerId: 'legacy',
      token: 'legacy',
      issuedAt: 0,
      expiresAt: 5,
    };
    writeFileSync(oldPath, `${JSON.stringify(record)}\n`);
    linkSync(oldPath, leasePath);
    assert.equal(recoverStaleWriterLeaseV5(leasePath, 6), true);
    assert.deepEqual(records(directory), []);
    assert.equal(existsSync(leasePath), false);
  });
});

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

test('publication: "symlink" never falls back and supports stale recovery', () => {
  const { directory, leasePath } = workspace();
  const held = [];
  withCleanup(directory, held, () => {
    try {
      const lease = DurableKnowledgeWriterLeaseV5.acquire(leasePath, {
        ttlMs: 20,
        now: () => 0,
        publication: 'symlink',
      });
      held.push(lease);
    } catch (error) {
      // Hosts that refuse symlinks must surface the failure, not hide it.
      assert.match(
        error.code,
        /^(EPERM|EACCES|ENOSYS|ENOTSUP|EOPNOTSUPP|UNKNOWN)$/
      );
      assert.deepEqual(records(directory), []);
      return;
    }
    assert.equal(lstatSync(leasePath).isSymbolicLink(), true);
    assert.equal(recoverStaleWriterLeaseV5(leasePath, 21), true);
    assert.deepEqual(readdirSync(directory), []);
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
