import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  blobPath,
  decisionPath,
  offerPath,
  readEndpoint,
  servedPath,
  writeBytesAtomic,
  writeEndpoint,
} from '../dist/store.js';

test('writeBytesAtomic uses unique temp files so concurrent same-PID writes do not race with ENOENT', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'knolo-store-atomic-'));
  try {
    const target = path.join(root, 'target.bin');
    await Promise.all(
      Array.from({ length: 16 }, (_, idx) =>
        writeBytesAtomic(target, new Uint8Array([idx, idx + 1, idx + 2]))
      )
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('readEndpoint rejects oversized endpoint.json and FIFOs; writeEndpoint validates HTTPS URLs; store paths reject blank store', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'knolo-store-endpoint-'));
  try {
    const hex64 = 'a'.repeat(64);
    for (const badStore of ['', '   ', null, 123, 'bad\0store']) {
      assert.throws(() => blobPath(badStore, hex64), /store must be a non-empty string/i);
      assert.throws(() => offerPath(badStore, `sha256-${hex64}`), /store must be a non-empty string/i);
      assert.throws(() => decisionPath(badStore, `sha256-${hex64}`), /store must be a non-empty string/i);
      assert.throws(() => servedPath(badStore, `sha256-${hex64}`), /store must be a non-empty string/i);
    }

    for (const badUrl of ['http://example.com', 'https://user:pass@example.com', 'https://example.com\n', 'not-a-url', null]) {
      await assert.rejects(
        () => writeEndpoint(root, badUrl),
        /V5 exchange endpoint url must be https\./
      );
    }

    // Oversized endpoint.json (> 64 KiB) must be rejected before JSON parse.
    const bigStore = path.join(root, 'big');
    const bigEndpoint = path.join(bigStore, 'endpoint.json');
    await writeEndpoint(bigStore, 'https://peer.example.com/exchange');
    writeFileSync(
      bigEndpoint,
      JSON.stringify({ url: `https://peer.example.com/${'a'.repeat(70_000)}` })
    );
    await assert.rejects(
      () => readEndpoint(bigStore),
      /V5 exchange endpoint file exceeds size limit\./
    );

    // Non-regular FIFO endpoint.json must reject without hanging.
    if (process.platform !== 'win32') {
      const fifoStore = path.join(root, 'fifo');
      await writeEndpoint(fifoStore, 'https://peer.example.com/exchange');
      const fifoPath = path.join(fifoStore, 'endpoint.json');
      rmSync(fifoPath);
      execFileSync('mkfifo', [fifoPath]);
      await assert.rejects(
        () => readEndpoint(fifoStore),
        /regular file/i
      );
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
