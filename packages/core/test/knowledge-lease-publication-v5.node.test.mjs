import assert from 'node:assert/strict';
import {
  copyFileSync,
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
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

test('hard-link recovery preserves unrelated names and a separately linked copy', () => {
  const { directory, leasePath } = workspace();
  const held = [];
  withCleanup(directory, held, () => {
    const stale = DurableKnowledgeWriterLeaseV5.acquire(leasePath, {
      ttlMs: 1,
      now: () => 0,
      token: 'with.dots',
      publication: 'hardlink',
    });
    held.push(stale);
    const alias = `${leasePath}.123.other.record`;
    const copy = `${leasePath}.${process.pid + 1}.with.dots.record`;
    linkSync(leasePath, alias);
    copyFileSync(leasePath, copy);
    linkSync(copy, join(directory, 'other.lock'));

    assert.equal(recoverStaleWriterLeaseV5(leasePath, 1), true);
    assert.equal(existsSync(leasePath), false);
    for (const path of [alias, copy]) {
      assert.deepEqual(
        JSON.parse(readFileSync(path, 'utf8')),
        stale.snapshot()
      );
    }
    assert.deepEqual(
      records(directory).sort(),
      [
        `knowledge.v5.lock.123.other.record`,
        `knowledge.v5.lock.${process.pid + 1}.with.dots.record`,
      ].sort()
    );
  });
});

test('hard-link recovery refuses to remove a same-token successor acquired during clock evaluation', () => {
  const { directory, leasePath } = workspace();
  const held = [];
  withCleanup(directory, held, () => {
    const stale = DurableKnowledgeWriterLeaseV5.acquire(leasePath, {
      ownerId: 'same-owner',
      token: 'same-token',
      ttlMs: 10,
      now: () => 0,
      publication: 'hardlink',
    });
    held.push(stale);

    let successor;
    assert.throws(
      () =>
        recoverStaleWriterLeaseV5(leasePath, () => {
          stale.release();
          successor = DurableKnowledgeWriterLeaseV5.acquire(leasePath, {
            ownerId: 'same-owner',
            token: 'same-token',
            ttlMs: 10,
            now: () => 0,
            publication: 'hardlink',
          });
          held.push(successor);
          return 20;
        }),
      /changed during stale recovery/
    );

    assert.equal(existsSync(leasePath), true);
    assert.deepEqual(
      JSON.parse(readFileSync(leasePath, 'utf8')),
      successor.snapshot()
    );
    assert.equal(records(directory).length, 1);
    successor.release();
    assert.equal(existsSync(leasePath), false);
    assert.deepEqual(records(directory), []);
  });
});

test('hard-link recovery rejects ambiguous matching candidates and concurrent rename replacement', () => {
  const { directory, leasePath } = workspace();
  const held = [];
  withCleanup(directory, held, () => {
    const stale = DurableKnowledgeWriterLeaseV5.acquire(leasePath, {
      ownerId: 'owner-a',
      token: 'dup-token',
      ttlMs: 5,
      now: () => 0,
      publication: 'hardlink',
    });
    held.push(stale);

    const extraMatchingLink = `${leasePath}.${process.pid + 99}.dup-token.record`;
    linkSync(leasePath, extraMatchingLink);
    assert.throws(
      () => recoverStaleWriterLeaseV5(leasePath, 10),
      /changed during stale recovery/
    );
    assert.equal(existsSync(leasePath), true);
    rmSync(extraMatchingLink, { force: true });

    const staged = join(directory, 'staged-replacement.lock');
    const replacement = DurableKnowledgeWriterLeaseV5.acquire(staged, {
      ownerId: 'owner-a',
      token: 'dup-token',
      ttlMs: 5,
      now: () => 0,
      publication: 'hardlink',
    });
    held.push(replacement);

    const movedAside = join(directory, 'moved-aside.lock');
    assert.throws(
      () =>
        recoverStaleWriterLeaseV5(leasePath, () => {
          renameSync(leasePath, movedAside);
          renameSync(staged, leasePath);
          return 10;
        }),
      /changed during stale recovery/
    );
    assert.equal(existsSync(leasePath), true);
    assert.deepEqual(
      JSON.parse(readFileSync(leasePath, 'utf8')),
      replacement.snapshot()
    );
    rmSync(movedAside, { force: true });
  });
});

test('assertActive, renew, and release detect ownership loss against an identical hard-link replacement', () => {
  const { directory, leasePath } = workspace();
  const held = [];
  withCleanup(directory, held, () => {
    let now = 0;
    const stale = DurableKnowledgeWriterLeaseV5.acquire(leasePath, {
      ownerId: 'shared',
      token: 'identical',
      ttlMs: 100,
      now: () => now,
      publication: 'hardlink',
    });
    held.push(stale);

    const backupLease = join(directory, 'old-lease-removed');
    const oldRecord = join(directory, records(directory)[0]);
    const backupRecord = join(directory, 'old-record-removed');
    renameSync(leasePath, backupLease);
    renameSync(oldRecord, backupRecord);
    const successor = DurableKnowledgeWriterLeaseV5.acquire(leasePath, {
      ownerId: 'shared',
      token: 'identical',
      ttlMs: 100,
      now: () => now,
      publication: 'hardlink',
    });
    held.push(successor);

    assert.throws(() => stale.assertActive(), /ownership was lost/);
    assert.throws(() => stale.renew(), /ownership was lost/);
    assert.throws(() => stale.release(), /ownership was lost/);
    assert.equal(existsSync(leasePath), true);
    successor.assertActive();
    successor.release();
    rmSync(backupLease, { force: true });
    rmSync(backupRecord, { force: true });
    assert.equal(existsSync(leasePath), false);
    assert.deepEqual(records(directory), []);
  });
});
