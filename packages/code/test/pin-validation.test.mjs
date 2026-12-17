import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildCodeImage, loadCodeImage, PIN_NAME } from '../dist/build.js';

test('loadCodeImage rejects invalid UTF-8 pin bytes, non-integer docs, and non-string chunkers', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-code-pin-'));
  try {
    await writeFile(
      path.join(dir, 'sample.ts'),
      'export function add(a: number, b: number) { return a + b; }\n',
      'utf8'
    );
    const pin = await buildCodeImage(dir);
    const pinPath = path.join(dir, '.knolo', PIN_NAME);

    // Valid pin loads cleanly.
    const loaded = await loadCodeImage(dir);
    assert.equal(loaded.pin.docs, pin.docs);

    // Invalid UTF-8 byte in pin file fails closed.
    const rawPin = await readFile(pinPath);
    const idx = rawPin.indexOf(Buffer.from('python-scan-v1'));
    assert.ok(idx >= 0);
    const badUtf8 = Buffer.from(rawPin);
    badUtf8[idx] = 0xff;
    await writeFile(pinPath, badUtf8);
    await assert.rejects(
      () => loadCodeImage(dir),
      (err) => err && err.code === 'CODE_PIN_MISMATCH'
    );

    // Negative / fractional docs fails closed.
    await writeFile(pinPath, JSON.stringify({ ...pin, docs: -1 }), 'utf8');
    await assert.rejects(
      () => loadCodeImage(dir),
      (err) => err && err.code === 'CODE_PIN_MISMATCH'
    );
    await writeFile(pinPath, JSON.stringify({ ...pin, docs: 1.5 }), 'utf8');
    await assert.rejects(
      () => loadCodeImage(dir),
      (err) => err && err.code === 'CODE_PIN_MISMATCH'
    );

    // Non-string chunker entries fail closed.
    await writeFile(
      pinPath,
      JSON.stringify({ ...pin, chunkers: [123] }),
      'utf8'
    );
    await assert.rejects(
      () => loadCodeImage(dir),
      (err) => err && err.code === 'CODE_PIN_MISMATCH'
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
