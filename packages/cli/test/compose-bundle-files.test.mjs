import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { readBundleFile } from '../bin/compose.mjs';

function sha256(bytes) {
  return `sha256-${createHash('sha256').update(bytes).digest('hex')}`;
}

function setupBundleDir(t) {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-compose-bundle-files-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const bundleDir = path.join(dir, 'bundle');
  mkdirSync(path.join(bundleDir, 'members'), { recursive: true });
  const payload = Buffer.from('verified-member-bytes');
  writeFileSync(path.join(bundleDir, 'members', 'beta.knolo'), payload);
  return { bundleDir, payload, validSha: sha256(payload) };
}

test('readBundleFile rejects duplicate path entries in bundle.files', (t) => {
  const { bundleDir, validSha } = setupBundleDir(t);
  const wrongSha = `sha256-${'0'.repeat(64)}`;

  assert.throws(
    () =>
      readBundleFile(
        bundleDir,
        {
          format: 'composition-bundle-1',
          version: 1,
          files: [
            { path: 'members/beta.knolo', sha256: validSha },
            { path: 'members/beta.knolo', sha256: wrongSha },
          ],
        },
        'members/beta.knolo'
      ),
    (error) =>
      error?.code === 'COMPOSITION_DIGEST_MISMATCH' &&
      /duplicate entries/.test(error.message)
  );
});

test('readBundleFile rejects sparse arrays, huge sparse arrays, -0 Proxy lengths, and mid-loop mutations', (t) => {
  const { bundleDir, validSha } = setupBundleDir(t);
  const entry = { path: 'members/beta.knolo', sha256: validSha };

  const smallSparse = [];
  smallSparse[1] = entry;
  assert.throws(
    () =>
      readBundleFile(bundleDir, { files: smallSparse }, 'members/beta.knolo'),
    (error) => error?.code === 'COMPOSITION_DIGEST_MISMATCH'
  );

  const hugeSparse = [];
  hugeSparse[10_000_000] = entry;
  assert.throws(
    () =>
      readBundleFile(bundleDir, { files: hugeSparse }, 'members/beta.knolo'),
    (error) => error?.code === 'COMPOSITION_DIGEST_MISMATCH'
  );

  const negZeroLengthFiles = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () =>
      readBundleFile(
        bundleDir,
        { files: negZeroLengthFiles },
        'members/beta.knolo'
      ),
    (error) => error?.code === 'COMPOSITION_DIGEST_MISMATCH'
  );

  const mutatingFiles = [undefined, entry];
  Object.defineProperty(mutatingFiles, 0, {
    enumerable: true,
    configurable: true,
    get() {
      mutatingFiles.length = 0;
      return { path: 'members/other.knolo', sha256: validSha };
    },
  });
  assert.throws(
    () =>
      readBundleFile(bundleDir, { files: mutatingFiles }, 'members/beta.knolo'),
    (error) => error?.code === 'COMPOSITION_DIGEST_MISMATCH'
  );
});

test('readBundleFile rejects revoked Proxies, throwing getters, and sha256 getter TOCTOU', (t) => {
  const { bundleDir, payload, validSha } = setupBundleDir(t);

  const revokedBundle = Proxy.revocable({ files: [] }, {});
  revokedBundle.revoke();
  assert.throws(
    () => readBundleFile(bundleDir, revokedBundle.proxy, 'members/beta.knolo'),
    (error) => error?.code === 'COMPOSITION_DIGEST_MISMATCH'
  );

  const revokedFiles = Proxy.revocable([], {});
  revokedFiles.revoke();
  assert.throws(
    () =>
      readBundleFile(
        bundleDir,
        { files: revokedFiles.proxy },
        'members/beta.knolo'
      ),
    (error) => error?.code === 'COMPOSITION_DIGEST_MISMATCH'
  );

  const revokedEntry = Proxy.revocable(
    { path: 'members/beta.knolo', sha256: validSha },
    {}
  );
  revokedEntry.revoke();
  assert.throws(
    () =>
      readBundleFile(
        bundleDir,
        { files: [revokedEntry.proxy] },
        'members/beta.knolo'
      ),
    (error) => error?.code === 'COMPOSITION_DIGEST_MISMATCH'
  );

  const throwingBundle = Object.defineProperty({}, 'files', {
    get() {
      throw new Error('boom-files');
    },
  });
  assert.throws(
    () => readBundleFile(bundleDir, throwingBundle, 'members/beta.knolo'),
    (error) => error?.code === 'COMPOSITION_DIGEST_MISMATCH'
  );

  const throwingEntry = Object.defineProperty({ sha256: validSha }, 'path', {
    enumerable: true,
    get() {
      throw new Error('boom-path');
    },
  });
  assert.throws(
    () =>
      readBundleFile(
        bundleDir,
        { files: [throwingEntry] },
        'members/beta.knolo'
      ),
    (error) => error?.code === 'COMPOSITION_DIGEST_MISMATCH'
  );

  // A getter on sha256 must only be read once (no TOCTOU between format check and digest compare).
  let reads = 0;
  const toctouEntry = {
    path: 'members/beta.knolo',
  };
  Object.defineProperty(toctouEntry, 'sha256', {
    enumerable: true,
    get() {
      reads += 1;
      return reads === 1 ? validSha : `sha256-${'f'.repeat(64)}`;
    },
  });
  assert.deepEqual(
    readBundleFile(bundleDir, { files: [toctouEntry] }, 'members/beta.knolo'),
    payload
  );
  assert.equal(reads, 1);
});

test('readBundleFile rejects Symbol and null-prototype relative paths without throwing TypeError', (t) => {
  const { bundleDir, validSha } = setupBundleDir(t);
  const bundle = {
    files: [{ path: 'members/beta.knolo', sha256: validSha }],
  };

  for (const badRelative of [
    Symbol('beta'),
    Object.create(null),
    '',
    undefined,
  ]) {
    assert.throws(
      () => readBundleFile(bundleDir, bundle, badRelative),
      (error) => error?.code === 'COMPOSITION_DIGEST_MISMATCH'
    );
  }
});
