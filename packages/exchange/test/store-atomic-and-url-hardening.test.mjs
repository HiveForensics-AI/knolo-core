import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import {
  readEndpoint,
  writeBytesAtomic,
  writeEndpoint,
} from '../dist/store.js';

test('writeBytesAtomic validates paths and uses intrinsic Uint8Array slots for Buffer, subarrays, stripped prototypes, and fakes', async () => {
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

    // Forged prototype, non-Uint8Array views, and detached ArrayBuffers must fail closed.
    const forged = Object.create(Uint8Array.prototype);
    await assert.rejects(
      () => writeBytesAtomic(path.join(dir, 'forged.bin'), forged),
      TypeError
    );
    await assert.rejects(
      () => writeBytesAtomic(path.join(dir, 'u16.bin'), new Uint16Array([1])),
      TypeError
    );
    await assert.rejects(
      () =>
        writeBytesAtomic(
          path.join(dir, 'dv.bin'),
          new DataView(new ArrayBuffer(4))
        ),
      TypeError
    );
    const ab = new ArrayBuffer(4);
    const detached = new Uint8Array(ab);
    structuredClone(ab, { transfer: [ab] });
    await assert.rejects(
      () => writeBytesAtomic(path.join(dir, 'detached.bin'), detached),
      TypeError
    );

    // Real Buffer, Uint8Array subarray, prototype-stripped Uint8Array, and cross-realm Uint8Array succeed.
    const bufPath = path.join(dir, 'buf.bin');
    await writeBytesAtomic(bufPath, Buffer.from([1, 2, 3]));
    assert.deepEqual([...(await readFile(bufPath))], [1, 2, 3]);

    const subPath = path.join(dir, 'sub.bin');
    await writeBytesAtomic(
      subPath,
      new Uint8Array([9, 4, 5, 6]).subarray(1, 3)
    );
    assert.deepEqual([...(await readFile(subPath))], [4, 5]);

    const strippedPath = path.join(dir, 'stripped.bin');
    const stripped = Object.setPrototypeOf(new Uint8Array([7, 8]), null);
    await writeBytesAtomic(strippedPath, stripped);
    assert.deepEqual([...(await readFile(strippedPath))], [7, 8]);

    const crossPath = path.join(dir, 'cross.bin');
    const cross = vm.runInNewContext('new Uint8Array([10, 11])');
    await writeBytesAtomic(crossPath, cross);
    assert.deepEqual([...(await readFile(crossPath))], [10, 11]);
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
