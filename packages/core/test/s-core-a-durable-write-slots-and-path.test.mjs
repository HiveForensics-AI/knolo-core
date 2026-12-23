import assert from 'node:assert/strict';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { writeFileDurablySync } from '../dist/durable_write.node.js';

function withDir(run) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'knolo-s-core-a-dw-'));
  try {
    run(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('writeFileDurablySync reads intrinsic TypedArray slots ignoring shadowed buffer/byteOffset/byteLength', () => {
  withDir((dir) => {
    const target = path.join(dir, 'intrinsic.bin');
    const backing = new Uint8Array([99, 10, 20, 30, 88]);
    const view = backing.subarray(1, 4);
    Object.defineProperty(view, 'buffer', {
      get() {
        return new Uint8Array([1, 2, 3, 4, 5]).buffer;
      },
      configurable: true,
    });
    Object.defineProperty(view, 'byteOffset', {
      get() {
        return 0;
      },
      configurable: true,
    });
    Object.defineProperty(view, 'byteLength', {
      get() {
        return 1;
      },
      configurable: true,
    });

    writeFileDurablySync(target, view);
    assert.deepEqual([...fs.readFileSync(target)], [10, 20, 30]);
  });
});

test('writeFileDurablySync snapshots bytes upfront and rejects detached buffers even with shadowed detached=false', () => {
  withDir((dir) => {
    const target = path.join(dir, 'detached.bin');
    const ab = new ArrayBuffer(8);
    const view = new Uint8Array(ab);
    view.set([1, 2, 3, 4, 5, 6, 7, 8]);
    structuredClone(ab, { transfer: [ab] });
    Object.defineProperty(ab, 'detached', { value: false, configurable: true });
    Object.defineProperty(view, 'buffer', {
      value: new ArrayBuffer(8),
      configurable: true,
    });

    assert.throws(() => writeFileDurablySync(target, view), /detached/i);
    assert.equal(fs.existsSync(target), false);

    // Mid-write mutation of caller buffer does not corrupt flushed output.
    const live = new Uint8Array([11, 22, 33, 44]);
    const snapTarget = path.join(dir, 'snap.bin');
    const origWriteSync = fs.writeSync;
    let mutated = false;
    fs.writeSync = (fd, buf, offset = 0, length = buf.byteLength - offset, pos) => {
      if (!mutated) {
        mutated = true;
        live.fill(0xff);
      }
      return origWriteSync(fd, buf, offset, Math.min(2, length), pos);
    };
    syncBuiltinESMExports();
    try {
      writeFileDurablySync(snapTarget, live);
    } finally {
      fs.writeSync = origWriteSync;
      syncBuiltinESMExports();
    }
    assert.deepEqual([...fs.readFileSync(snapTarget)], [11, 22, 33, 44]);
  });
});

test('writeFileDurablySync rejects dot-segment directory paths, lone surrogates, and supports long basenames', () => {
  withDir((dir) => {
    for (const badPath of [
      `${dir}/.`,
      `${dir}\\.`,
      `${dir}/..`,
      `${dir}\\..`,
    ]) {
      assert.throws(
        () => writeFileDurablySync(badPath, new Uint8Array([1])),
        /directory path/i
      );
    }

    assert.throws(
      () => writeFileDurablySync(path.join(dir, 'bad-\uD800-name.bin'), new Uint8Array([1])),
      /filePath/i
    );

    const longName = `${'a'.repeat(160)}.bin`;
    const longTarget = path.join(dir, longName);
    writeFileDurablySync(longTarget, new Uint8Array([7, 8, 9]));
    assert.deepEqual([...fs.readFileSync(longTarget)], [7, 8, 9]);
  });
});
