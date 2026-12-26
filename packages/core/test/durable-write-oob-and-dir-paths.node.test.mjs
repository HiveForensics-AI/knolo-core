import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { writeFileDurablySync } from '../dist/durable_write.node.js';

function withDir(run) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'knolo-durable-oob-dir-'));
  try {
    run(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('writeFileDurablySync rejects out-of-bounds ResizableArrayBuffer views without truncating existing file', () => {
  withDir((dir) => {
    const target = path.join(dir, 'state.bin');
    fs.writeFileSync(target, Buffer.from('precious-state'));

    const rab = new ArrayBuffer(16, { maxByteLength: 32 });
    const view = new Uint8Array(rab, 8, 8);
    view.fill(9);
    rab.resize(4);

    assert.throws(
      () => writeFileDurablySync(target, view),
      /detached or out-of-bounds/i
    );
    assert.equal(fs.readFileSync(target, 'utf8'), 'precious-state');
    assert.deepEqual(fs.readdirSync(dir), ['state.bin']);

    // In-bounds ResizableArrayBuffer view still writes normally.
    const validRab = new ArrayBuffer(8, { maxByteLength: 16 });
    const validView = new Uint8Array(validRab, 2, 4);
    validView.set([10, 20, 30, 40]);
    writeFileDurablySync(target, validView);
    assert.deepEqual(Array.from(fs.readFileSync(target)), [10, 20, 30, 40]);
  });
});

test('writeFileDurablySync rejects trailing dot directory paths, bare drive specs, and existing directories without creating temp files', () => {
  withDir((dir) => {
    const sub = path.join(dir, 'sub');
    fs.mkdirSync(sub);

    for (const badPath of [
      `${sub}/.`,
      `${sub}/..`,
      `${sub}\\.`,
      `${sub}\\..`,
      'C:',
      sub,
    ]) {
      assert.throws(
        () => writeFileDurablySync(badPath, Uint8Array.from([1, 2, 3])),
        /directory path/i,
        `expected directory path error for ${badPath}`
      );
    }

    assert.deepEqual(fs.readdirSync(dir), ['sub']);
    assert.deepEqual(fs.readdirSync(sub), []);
  });
});
