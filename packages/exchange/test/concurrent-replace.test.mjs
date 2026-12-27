import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { writeBytesAtomic } from '../dist/store.js';
import { serializeWindowsRenames } from '../dist/windows-rename.js';

test('concurrent replacements leave a complete payload and no temporary files', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-replace-'));
  try {
    const target = path.join(dir, 'image.bin');
    const payloads = Array.from({ length: 32 }, (_, i) =>
      Buffer.alloc(1024 + i, i)
    );
    // Allow every writer (including cleanup on error) to finish before inspection.
    const results = await Promise.allSettled(
      payloads.map((bytes) => writeBytesAtomic(target, bytes))
    );
    assert.deepEqual(readdirSync(dir), ['image.bin']);
    const saved = readFileSync(target);
    assert.ok(payloads.some((bytes) => saved.equals(bytes)));
    for (const result of results) {
      if (result.status === 'rejected') throw result.reason;
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a failed Windows replacement releases its destination without blocking other files', async () => {
  const starts = [];
  const failure = Object.assign(new Error('missing source'), {
    code: 'ENOENT',
  });
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const replace = serializeWindowsRenames(async (from, to) => {
    starts.push([from, to]);
    if (from === 'first') {
      await gate;
      throw failure;
    }
  });

  const target = 'D:\\store\\image.bin';
  const alias = 'd:/STORE/./image.bin';
  const other = 'D:\\store\\other.bin';
  const results = Promise.allSettled([
    replace('first', target),
    replace('next', alias),
    replace('other', other),
  ]);
  try {
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(starts, [
      ['first', target],
      ['other', other],
    ]);
  } finally {
    release();
  }
  const [a, b, c] = await results;
  assert.equal(a.status, 'rejected');
  assert.equal(a.reason, failure);
  assert.equal(b.status, 'fulfilled');
  assert.equal(c.status, 'fulfilled');
  assert.deepEqual(starts[2], ['next', alias]);
  assert.equal(starts.length, 3);
});

test('transient Windows sharing errors reuse the same two paths', async () => {
  const attempts = [];
  const replace = serializeWindowsRenames(async (from, to) => {
    attempts.push([from, to]);
    if (attempts.length === 1)
      throw Object.assign(new Error(), { code: 'EBUSY' });
    if (attempts.length === 2)
      throw Object.assign(new Error(), { code: 'EPERM' });
  });
  await replace('image.tmp', 'image');
  assert.deepEqual(attempts, Array(3).fill(['image.tmp', 'image']));
});

test('a persistent sharing error stops after two retries and keeps the last error', async () => {
  const failures = [];
  const replace = serializeWindowsRenames(async () => {
    const err = Object.assign(new Error('read only'), { code: 'EACCES' });
    failures.push(err);
    throw err;
  });
  await assert.rejects(
    replace('image.tmp', 'image'),
    (err) => err === failures.at(-1)
  );
  assert.equal(failures.length, 3);
});
