import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import test from 'node:test';
import { readEndpoint, writeBytesAtomic, writeEndpoint } from '../dist/store.js';

test('writeBytesAtomic rejects invalid paths and non-Uint8Array buffers', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'knolo-store-atomic-'));
  try {
    await assert.rejects(
      () => writeBytesAtomic('   ', new Uint8Array([1])),
      /non-empty string/
    );
    await assert.rejects(
      () => writeBytesAtomic(path.join(dir, 'bad\0.bin'), new Uint8Array([1])),
      /non-empty string/
    );
    await assert.rejects(
      () => writeBytesAtomic(path.join(dir, 'ok.bin'), 'not-bytes'),
      TypeError
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('writeEndpoint and readEndpoint reject padded, query, and fragment URLs and strip trailing slashes', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'knolo-store-url-'));
  try {
    for (const bad of [
      ' https://exchange.example.com ',
      'https://exchange.example.com?a=1',
      'https://exchange.example.com#frag',
    ]) {
      await assert.rejects(() => writeEndpoint(dir, bad), /must be https/);
    }
    await writeEndpoint(dir, 'https://exchange.example.com///');
    assert.equal(await readEndpoint(dir), 'https://exchange.example.com');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
