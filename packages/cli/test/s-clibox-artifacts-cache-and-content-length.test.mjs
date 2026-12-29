import assert from 'node:assert/strict';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  downloadBlobToTemp,
  installCachedArtifact,
  readArtifact,
  stageCachedArtifact,
} from '../bin/registry/artifacts.mjs';

test('readArtifact, stageCachedArtifact, and installCachedArtifact validate paths, reject directories, and return standalone copies', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-artifacts-test-'));
  try {
    await assert.rejects(() => readArtifact('bad\0path'), /NUL bytes/);
    await assert.rejects(() => readArtifact('   '), /non-empty string/);
    await assert.rejects(() => readArtifact(dir), /regular file/);
    await assert.rejects(
      () => stageCachedArtifact(dir, path.join(dir, 'out.bin')),
      /regular file/
    );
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

    // Multi-chunk (>135 KiB) distinct-byte artifact read preserves exact bytes in a standalone Uint8Array
    const multiSize = 140_000;
    const multiBuf = new Uint8Array(multiSize);
    for (let i = 0; i < multiSize; i += 1) {
      multiBuf[i] = (i * 31 + 7) & 0xff;
    }
    const multiSrc = path.join(dir, 'multi.bin');
    writeFileSync(multiSrc, multiBuf);
    const multiLoaded = await readArtifact(multiSrc);
    assert.equal(multiLoaded.byteOffset, 0);
    assert.equal(multiLoaded.buffer.byteLength, multiSize);
    assert.equal(Buffer.isBuffer(multiLoaded), false);
    assert.deepEqual(multiLoaded, multiBuf);

    // Existing directory at cache target must fail closed
    const existingDir = path.join(dir, 'dir-cache-target');
    mkdirSync(existingDir);
    await assert.rejects(
      () => installCachedArtifact(src, existingDir),
      /directory/
    );

    const cacheTarget = path.join(dir, 'cache', 'pack.bin');
    const installed = await installCachedArtifact(src, cacheTarget);
    assert.equal(installed, cacheTarget);
    assert.deepEqual(readFileSync(cacheTarget), Buffer.from([1, 2, 3, 4]));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('downloadBlobToTemp rejects non-decimal, numeric -0, and revoked-Proxy Content-Length values plus expectedSize -0', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-artifacts-cl-'));
  try {
    await assert.rejects(
      () =>
        downloadBlobToTemp('https://blob.example/pack.knolo', {
          tempDir: dir,
          expectedSize: -0,
          fetchImpl: async () => {
            throw new Error('should not fetch');
          },
        }),
      /Manifest sizeBytes is invalid/
    );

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

    // Numeric -0 returned by custom headers object/getter must be rejected (not coerced via String(-0) === '0')
    for (const badHeaders of [
      { get: () => -0 },
      { 'content-length': -0 },
      { 'Content-Length': -0 },
    ]) {
      await assert.rejects(
        () =>
          downloadBlobToTemp('https://blob.example/pack.knolo', {
            tempDir: dir,
            fetchImpl: async () => ({
              ok: true,
              status: 200,
              headers: badHeaders,
              arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
            }),
          }),
        /Content-Length is invalid/
      );
    }

    // Revoked Proxy headers fail closed as invalid Content-Length
    const { proxy: revokedHeaders, revoke: revokeHeaders } = Proxy.revocable(
      {},
      {}
    );
    revokeHeaders();
    await assert.rejects(
      () =>
        downloadBlobToTemp('https://blob.example/pack.knolo', {
          tempDir: dir,
          fetchImpl: async () => ({
            ok: true,
            status: 200,
            headers: revokedHeaders,
            arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
          }),
        }),
      /Content-Length is invalid/
    );

    // Inherited prototype content-length is ignored; whitespace-only Content-Length is treated as absent
    const inheritedHeaders = Object.create({ 'content-length': '999' });
    const resInherited = await downloadBlobToTemp(
      'https://blob.example/pack.knolo',
      {
        tempDir: dir,
        expectedSize: 3,
        fetchImpl: async () => ({
          ok: true,
          status: 200,
          headers: inheritedHeaders,
          arrayBuffer: async () => new Uint8Array([4, 5, 6]).buffer,
        }),
      }
    );
    assert.equal(resInherited.sizeBytes, 3);
    assert.equal(resInherited.contentLength, undefined);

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
