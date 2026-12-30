import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  readBounded,
  readBoundedJson,
  readBoundedText,
} from '../bin/kar-limits.mjs';

test('readBounded avoids retaining Buffer.allocUnsafe slab views and reads small/multi-chunk files accurately', () => {
  const source = readFileSync(
    new URL('../bin/kar-limits.mjs', import.meta.url),
    'utf8'
  );
  assert.equal(source.includes('Buffer.allocUnsafe'), false);

  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-kar-limits-'));
  try {
    const smallFile = path.join(dir, 'small.bin');
    const smallPayload = Buffer.from('0123456789abcdef'.repeat(32), 'utf8'); // 512 bytes (< 4096 slab threshold)
    writeFileSync(smallFile, smallPayload);

    const exact = readBounded(smallFile, smallPayload.length);
    assert.deepEqual(exact, smallPayload);

    assert.throws(
      () => readBounded(smallFile, smallPayload.length - 1),
      /KAR_INPUT_TOO_LARGE/
    );

    const emptyFile = path.join(dir, 'empty.bin');
    writeFileSync(emptyFile, Buffer.alloc(0));
    assert.deepEqual(readBounded(emptyFile, 0), Buffer.alloc(0));

    // Multi-chunk read (> 64 KiB CHUNK_BYTES)
    const largeFile = path.join(dir, 'large.bin');
    const largePayload = Buffer.alloc(140_000);
    for (let i = 0; i < largePayload.length; i += 1) {
      largePayload[i] = (i * 31 + 7) & 0xff;
    }
    writeFileSync(largeFile, largePayload);
    const readLarge = readBounded(largeFile, largePayload.length);
    assert.deepEqual(readLarge, largePayload);
    assert.throws(
      () => readBounded(largeFile, largePayload.length - 1),
      /KAR_INPUT_TOO_LARGE/
    );

    // Directory must still fail with KAR_INPUT_NOT_A_FILE on Windows and POSIX
    assert.throws(() => readBounded(dir, 1024), /KAR_INPUT_NOT_A_FILE/);

    // Invalid limits including -0 must still be rejected
    assert.throws(() => readBounded(smallFile, -0), /KAR_INPUT_LIMIT_INVALID/);
    assert.throws(() => readBounded(smallFile, -1), /KAR_INPUT_LIMIT_INVALID/);
    assert.throws(
      () => readBounded(smallFile, Number.NaN),
      /KAR_INPUT_LIMIT_INVALID/
    );

    // Text and JSON helpers continue to work on exact byte caps
    const jsonFile = path.join(dir, 'data.json');
    const jsonText = JSON.stringify({ ok: true, count: 42 });
    writeFileSync(jsonFile, jsonText, 'utf8');
    assert.equal(
      readBoundedText(jsonFile, Buffer.byteLength(jsonText, 'utf8')),
      jsonText
    );
    assert.deepEqual(
      readBoundedJson(jsonFile, Buffer.byteLength(jsonText, 'utf8')),
      {
        ok: true,
        count: 42,
      }
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('readBounded rejects invalid paths, NUL bytes, revoked Proxies, and invalid UTF-8 in readBoundedText', () => {
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();
  assert.throws(() => readBounded(revoked, 1024), /KAR_INPUT_PATH_INVALID/);
  assert.throws(() => readBounded('', 1024), /KAR_INPUT_PATH_INVALID/);
  assert.throws(
    () => readBounded('bad\0path.txt', 1024),
    /KAR_INPUT_PATH_INVALID/
  );

  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-kar-limits-utf8-'));
  try {
    const badUtf8 = path.join(dir, 'bad.txt');
    writeFileSync(badUtf8, Buffer.from([0xff, 0xfe, 0x80]));
    assert.throws(() => readBoundedText(badUtf8, 1024), /KAR_INPUT_NOT_UTF8/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
