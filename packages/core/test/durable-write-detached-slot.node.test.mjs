import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { writeFileDurablySync } from '../dist/durable_write.node.js';

test('writeFileDurablySync uses intrinsic ArrayBuffer.prototype.detached rather than spoofed own detached property', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'knolo-durable-detached-'));
  try {
    const target = path.join(dir, 'out.bin');
    const bytes = new Uint8Array([1, 2, 3]);
    Object.defineProperty(bytes.buffer, 'detached', { value: true });
    writeFileDurablySync(target, bytes);
    assert.deepEqual(Array.from(fs.readFileSync(target)), [1, 2, 3]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
