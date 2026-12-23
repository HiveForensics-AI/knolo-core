import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  downloadBlobToTemp,
  installCachedArtifact,
  readArtifact,
  stageCachedArtifact,
} from '../bin/registry/artifacts.mjs';

test('readArtifact, stageCachedArtifact, and installCachedArtifact validate paths and reject directories', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-artifacts-test-'));
  try {
    await assert.rejects(() => readArtifact('bad\0path'), /NUL bytes/);
    await assert.rejects(() => readArtifact('   '), /non-empty string/);
    await assert.rejects(() => readArtifact(dir), /regular file/);
    await assert.rejects(() => stageCachedArtifact(dir, path.join(dir, 'out.bin')), /regular file/);
    await assert.rejects(
      () => installCachedArtifact(path.join(dir, 'a.bin'), 'bad\0cache'),
      /NUL bytes/
    );

    const src = path.join(dir, 'pack.bin');
    writeFileSync(src, Buffer.from([1, 2, 3, 4]));
    const loaded = await readArtifact(src);
    assert.deepEqual(loaded, new Uint8Array([1, 2, 3, 4]));
    assert.equal(loaded.byteOffset, 0);
    assert.equal(loaded.buffer.byteLength, 4);
    assert.equal(Buffer.isBuffer(loaded), false);

    const cacheTarget = path.join(dir, 'cache', 'pack.bin');
    const installed = await installCachedArtifact(src, cacheTarget);
    assert.equal(installed, cacheTarget);
    assert.deepEqual(readFileSync(cacheTarget), Buffer.from([1, 2, 3, 4]));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('downloadBlobToTemp rejects non-decimal Content-Length values like hex, scientific notation, and signed values', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-artifacts-cl-'));
  try {
    for (const bad of ['0x10', '1e3', '-0', '+5', '12.5']) {
      await assert.rejects(
        () =>
          downloadBlobToTemp('https://blob.example/pack.knolo', {
            tempDir: dir,
            fetchImpl: async () => ({
              ok: true,
              status: 200,
              headers: new Headers({ 'content-length': bad }),
              arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
            }),
          }),
        /Content-Length is invalid/
      );
    }

    // Whitespace-only Content-Length must be treated as absent, not 0
    const res = await downloadBlobToTemp('https://blob.example/pack.knolo', {
      tempDir: dir,
      expectedSize: 3,
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        headers: { get: () => '   ' },
        arrayBuffer: async () => new Uint8Array([7, 8, 9]).buffer,
      }),
    });
    assert.equal(res.sizeBytes, 3);
    assert.equal(res.contentLength, undefined);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
