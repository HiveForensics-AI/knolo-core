import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { writeFileDurablySync } from '../dist/durable_write.node.js';

function withDir(run) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'knolo-durable-hardening-'));
  try {
    run(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('writeFileDurablySync rejects detached ArrayBuffer without truncating existing file', () => {
  withDir((dir) => {
    const target = path.join(dir, 'state.bin');
    fs.writeFileSync(target, Buffer.from('precious-state'));
    const backing = new ArrayBuffer(16);
    const view = new Uint8Array(backing);
    view.fill(7);
    structuredClone(backing, { transfer: [backing] });
    // Node 20 has no ArrayBuffer.prototype.detached. A transferred buffer
    // still reports byteLength 0, and Node 22 also sets detached.
    assert.equal(backing.byteLength, 0);
    if (typeof backing.detached === 'boolean') {
      assert.equal(backing.detached, true);
    }

    assert.throws(
      () => writeFileDurablySync(target, view),
      /detached ArrayBuffer/i
    );
    assert.equal(fs.readFileSync(target, 'utf8'), 'precious-state');
    assert.deepEqual(fs.readdirSync(dir), ['state.bin']);
  });
});

test('writeFileDurablySync rejects Symbol.toStringTag-spoofed TypedArrays and accepts cross-realm Uint8Array', () => {
  withDir((dir) => {
    const target = path.join(dir, 'bytes.bin');
    const spoofed = new Int32Array([0x11223344]);
    Object.defineProperty(spoofed, Symbol.toStringTag, {
      value: 'Uint8Array',
      configurable: true,
    });
    assert.throws(
      () => writeFileDurablySync(target, spoofed),
      /Uint8Array/i
    );
    assert.equal(fs.existsSync(target), false);

    const crossRealm = runInNewContext('new Uint8Array([65, 66, 67])');
    writeFileDurablySync(target, crossRealm);
    assert.equal(fs.readFileSync(target, 'utf8'), 'ABC');
  });
});

test('writeFileDurablySync rejects trailing-separator and dot directory paths before creating temp files', () => {
  withDir((dir) => {
    const sub = path.join(dir, 'subdir');
    fs.mkdirSync(sub);
    for (const bad of [`${sub}/`, `${sub}\\`, '.', '..']) {
      assert.throws(
        () => writeFileDurablySync(bad, new Uint8Array([1, 2, 3])),
        /directory path/i
      );
    }
    assert.deepEqual(fs.readdirSync(sub), []);
  });
});
