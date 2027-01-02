import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { writeFileDurablySync } from '../dist/durable_write.node.js';

function withDir(run) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'knolo-durable-write-'));
  try {
    run(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// Reproduces the Windows handle rules on any host: a flush needs a writable
// file handle, and a directory handle can never be flushed.
function withWindowsHandles(run) {
  const platform = Object.getOwnPropertyDescriptor(process, 'platform');
  const { openSync, fsyncSync } = fs;
  const readOnly = new Set();
  const flushed = [];
  fs.openSync = (file, flags, mode) => {
    const fd = openSync(file, flags, mode);
    if (flags === 'r') readOnly.add(fd);
    else readOnly.delete(fd);
    return fd;
  };
  fs.fsyncSync = (fd) => {
    if (readOnly.has(fd))
      throw Object.assign(new Error('EPERM: fsync'), { code: 'EPERM' });
    fsyncSync(fd);
    flushed.push(fd);
  };
  Object.defineProperty(process, 'platform', { ...platform, value: 'win32' });
  syncBuiltinESMExports();
  try {
    run(flushed);
  } finally {
    Object.assign(fs, { openSync, fsyncSync });
    Object.defineProperty(process, 'platform', platform);
    syncBuiltinESMExports();
  }
}

test('durable writes create parent directories and replace existing bytes', () => {
  withDir((dir) => {
    const file = path.join(dir, 'nested', 'state.bin');
    writeFileDurablySync(file, Uint8Array.from([1, 2, 3]));
    writeFileDurablySync(file, Uint8Array.from([4]));
    assert.deepEqual([...fs.readFileSync(file)], [4]);
    assert.deepEqual(fs.readdirSync(path.dirname(file)), ['state.bin']);
  });
});

test(
  'durable writes keep the permission bits of the file they replace',
  { skip: process.platform === 'win32' && 'POSIX permission bits' },
  () => {
    withDir((dir) => {
      const file = path.join(dir, 'state.bin');
      const bits = (target) => fs.statSync(target).mode & 0o777;
      const umask = process.umask(0o022);
      const { writeSync } = fs;
      const whileWriting = [];
      fs.writeSync = (fd, ...rest) => {
        whileWriting.push(fs.fstatSync(fd).mode & 0o777);
        return writeSync(fd, ...rest);
      };
      syncBuiltinESMExports();
      try {
        writeFileDurablySync(file, Uint8Array.of(1));
        assert.equal(bits(file), 0o644);
        for (const mode of [0o600, 0o664, 0o440]) {
          fs.chmodSync(file, mode);
          whileWriting.length = 0;
          writeFileDurablySync(file, Uint8Array.of(mode & 0xff));
          assert.equal(bits(file), mode);
          assert.deepEqual(whileWriting, [mode]);
          assert.deepEqual([...fs.readFileSync(file)], [mode & 0xff]);
        }
        assert.deepEqual(fs.readdirSync(dir), ['state.bin']);
      } finally {
        process.umask(umask);
        fs.writeSync = writeSync;
        syncBuiltinESMExports();
      }
    });
  }
);

test('durable writes flush through a writable handle under Windows rules', () => {
  withDir((dir) => {
    withWindowsHandles((flushed) => {
      const file = path.join(dir, 'state.bin');
      writeFileDurablySync(file, Uint8Array.from([7]));
      assert.deepEqual([...fs.readFileSync(file)], [7]);
      assert.equal(flushed.length, 1);
    });
  });
});

// Another process reads the file and closes it shortly after. Windows refuses
// to rename over a file that is still open, so the write has to wait.
const HOLD_OPEN = [
  "const fs = require('node:fs');",
  "const fd = fs.openSync(process.argv[1], 'r');",
  "process.stdout.write('open\\n');",
  'setTimeout(() => fs.closeSync(fd), 150);',
].join(' ');

test('durable writes replace a file that another process is still reading', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'knolo-durable-write-'));
  let exited;
  try {
    const file = path.join(dir, 'state.bin');
    writeFileDurablySync(file, Uint8Array.from([1]));
    const reader = spawn(process.execPath, ['-e', HOLD_OPEN, file], {
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    exited = once(reader, 'exit');
    await once(reader.stdout, 'data');
    writeFileDurablySync(file, Uint8Array.from([2]));
    assert.deepEqual(await exited, [0, null]);
    assert.deepEqual([...fs.readFileSync(file)], [2]);
    assert.deepEqual(fs.readdirSync(dir), ['state.bin']);
  } finally {
    await exited;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('durable writes stop retrying a refused Windows rename and keep its error', () => {
  withDir((dir) => {
    const file = path.join(dir, 'state.bin');
    const platform = Object.getOwnPropertyDescriptor(process, 'platform');
    const { renameSync } = fs;
    let attempts = 0;
    fs.renameSync = () => {
      attempts += 1;
      throw Object.assign(new Error('EPERM: rename'), { code: 'EPERM' });
    };
    syncBuiltinESMExports();
    try {
      for (const [name, expected] of [
        ['linux', 1],
        ['win32', 7],
      ]) {
        attempts = 0;
        Object.defineProperty(process, 'platform', {
          ...platform,
          value: name,
        });
        assert.throws(() => writeFileDurablySync(file, Uint8Array.from([1])), {
          code: 'EPERM',
        });
        assert.equal(attempts, expected, name);
        assert.deepEqual(fs.readdirSync(dir), []);
      }
    } finally {
      fs.renameSync = renameSync;
      Object.defineProperty(process, 'platform', platform);
      syncBuiltinESMExports();
    }
  });
});

test('a failed durable write keeps the target and removes the temp file', () => {
  withDir((dir) => {
    const target = path.join(dir, 'occupied');
    fs.mkdirSync(target);
    fs.writeFileSync(path.join(target, 'keep'), 'kept');
    assert.throws(() => writeFileDurablySync(target, Uint8Array.from([1])));
    assert.deepEqual(fs.readdirSync(dir), ['occupied']);
    assert.equal(fs.readFileSync(path.join(target, 'keep'), 'utf8'), 'kept');
  });
});

test('durable writes use unique exclusive temp handles without following predictable symlinks', () => {
  withDir((dir) => {
    const file = path.join(dir, 'state.bin');
    const sentinel = path.join(dir, 'sentinel.txt');
    fs.writeFileSync(sentinel, 'do-not-touch');

    const fixedNow = 1700000000000;
    const predictableTmp = `${file}.${process.pid}.${fixedNow}.tmp`;
    fs.symlinkSync(sentinel, predictableTmp);

    const origNow = Date.now;
    const origOpenSync = fs.openSync;
    const openedTempCalls = [];
    Date.now = () => fixedNow;
    fs.openSync = (p, flags, mode) => {
      if (typeof p === 'string' && p.endsWith('.tmp')) {
        openedTempCalls.push({ path: p, flags });
      }
      return origOpenSync(p, flags, mode);
    };
    syncBuiltinESMExports();
    try {
      writeFileDurablySync(file, Uint8Array.from([10, 20, 30]));
      writeFileDurablySync(file, Uint8Array.from([40, 50]));
    } finally {
      Date.now = origNow;
      fs.openSync = origOpenSync;
      syncBuiltinESMExports();
    }

    assert.equal(fs.readFileSync(sentinel, 'utf8'), 'do-not-touch');
    assert.equal(fs.lstatSync(predictableTmp).isSymbolicLink(), true);
    assert.deepEqual([...fs.readFileSync(file)], [40, 50]);
    assert.equal(openedTempCalls.length, 2);
    assert.equal(openedTempCalls[0].flags, 'wx');
    assert.equal(openedTempCalls[1].flags, 'wx');
    assert.notEqual(openedTempCalls[0].path, openedTempCalls[1].path);
  });
});

test('durable writes loop across short writeSync calls and preserve Uint8Array views', () => {
  withDir((dir) => {
    const file = path.join(dir, 'chunked.bin');
    const backing = Uint8Array.from([99, 98, 1, 2, 3, 4, 5, 6, 7, 97]);
    const view = backing.subarray(2, 9);

    const origWriteSync = fs.writeSync;
    let writeCalls = 0;
    fs.writeSync = (
      fd,
      buffer,
      offset = 0,
      length = buffer.byteLength - offset,
      position
    ) => {
      writeCalls += 1;
      const chunkLen = Math.min(2, length);
      return origWriteSync(fd, buffer, offset, chunkLen, position);
    };
    syncBuiltinESMExports();
    try {
      writeFileDurablySync(file, view);
    } finally {
      fs.writeSync = origWriteSync;
      syncBuiltinESMExports();
    }

    assert.ok(
      writeCalls >= 4,
      `expected short-write looping, got ${writeCalls}`
    );
    assert.deepEqual([...fs.readFileSync(file)], [1, 2, 3, 4, 5, 6, 7]);
  });
});

test('durable writes preserve the original error when temp cleanup fails and do not unlink unowned paths on EEXIST', () => {
  withDir((dir) => {
    const file = path.join(dir, 'state.bin');
    const origRenameSync = fs.renameSync;
    const origRmSync = fs.rmSync;
    fs.renameSync = () => {
      throw Object.assign(new Error('ENOSPC: disk full'), { code: 'ENOSPC' });
    };
    fs.rmSync = () => {
      throw Object.assign(new Error('EACCES: cleanup denied'), {
        code: 'EACCES',
      });
    };
    syncBuiltinESMExports();
    try {
      assert.throws(
        () => writeFileDurablySync(file, Uint8Array.from([1, 2])),
        (err) => err && err.code === 'ENOSPC'
      );
    } finally {
      fs.renameSync = origRenameSync;
      fs.rmSync = origRmSync;
      syncBuiltinESMExports();
    }

    const origOpenSync = fs.openSync;
    let rmCalled = false;
    fs.openSync = () => {
      throw Object.assign(new Error('EEXIST: already exists'), {
        code: 'EEXIST',
      });
    };
    fs.rmSync = (...args) => {
      rmCalled = true;
      return origRmSync(...args);
    };
    syncBuiltinESMExports();
    try {
      assert.throws(
        () => writeFileDurablySync(file, Uint8Array.from([3])),
        (err) => err && err.code === 'EEXIST'
      );
    } finally {
      fs.openSync = origOpenSync;
      fs.rmSync = origRmSync;
      syncBuiltinESMExports();
    }
    assert.equal(rmCalled, false);
  });
});

test('durable writes reject invalid filePath and non-Uint8Array bytes before touching disk', () => {
  withDir((dir) => {
    const nested = path.join(dir, 'should-not-exist', 'out.bin');
    for (const badPath of ['', '   ', null, 123, `${dir}/bad\0name`]) {
      assert.throws(
        () => writeFileDurablySync(badPath, Uint8Array.from([1])),
        /filePath/i
      );
    }
    for (const badBytes of ['hello', null, undefined, [1, 2, 3], {}]) {
      assert.throws(
        () => writeFileDurablySync(nested, badBytes),
        /Uint8Array/i
      );
    }
    assert.deepEqual(fs.readdirSync(dir), []);
  });
});
