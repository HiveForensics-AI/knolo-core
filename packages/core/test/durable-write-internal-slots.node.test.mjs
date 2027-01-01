import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { writeFileDurablySync } from '../dist/durable_write.node.js';

test('writeFileDurablySync snapshots Uint8Array via internal slots even when buffer/byteLength are shadowed', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-durable-slots-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const target = join(dir, 'payload.bin');

  const backing = new Uint8Array([10, 20, 30, 40, 50]);
  const slice = backing.subarray(1, 4);
  Object.defineProperty(slice, 'buffer', {
    get() {
      return new ArrayBuffer(0);
    },
  });
  Object.defineProperty(slice, 'byteOffset', {
    get() {
      return 99999;
    },
  });
  Object.defineProperty(slice, 'byteLength', {
    get() {
      return 0;
    },
  });

  writeFileDurablySync(target, slice);
  assert.deepEqual(
    new Uint8Array(readFileSync(target)),
    new Uint8Array([20, 30, 40])
  );
});

test('writeFileDurablySync rejects a detached Uint8Array even when buffer property is shadowed with a live buffer', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-durable-detached-shadow-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const target = join(dir, 'payload.bin');

  const ab = new ArrayBuffer(4);
  const view = new Uint8Array(ab);
  view.set([1, 2, 3, 4]);
  structuredClone(ab, { transfer: [ab] });

  Object.defineProperty(view, 'buffer', {
    get() {
      return new ArrayBuffer(4);
    },
  });

  assert.throws(
    () => writeFileDurablySync(target, view),
    /detached ArrayBuffer/i
  );
});
