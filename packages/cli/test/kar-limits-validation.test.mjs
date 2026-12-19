import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  readBounded,
  readBoundedText,
} from '../bin/kar-limits.mjs';

test('readBounded rejects invalid maxBytes values instead of bypassing the byte cap', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-kar-limits-'));
  try {
    const file = path.join(dir, 'sample.txt');
    writeFileSync(file, 'hello world');
    for (const bad of [
      undefined,
      null,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      -1,
      -0,
      1.5,
      '100',
      Number.MAX_SAFE_INTEGER + 1,
    ]) {
      assert.throws(
        () => readBounded(file, bad),
        /KAR_INPUT_LIMIT_INVALID/,
        `expected KAR_INPUT_LIMIT_INVALID for ${String(bad)}`
      );
    }

    assert.equal(readBounded(file, 11).toString('utf8'), 'hello world');
    assert.equal(readBoundedText(file, 11), 'hello world');
    assert.throws(() => readBounded(file, 10), /KAR_INPUT_TOO_LARGE/);
    assert.throws(() => readBounded(dir, 100), /KAR_INPUT_NOT_A_FILE/);

    const emptyFile = path.join(dir, 'empty.txt');
    writeFileSync(emptyFile, '');
    assert.equal(readBounded(emptyFile, 0).length, 0);
    assert.throws(() => readBounded(file, 0), /KAR_INPUT_TOO_LARGE/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
