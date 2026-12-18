import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import test from 'node:test';
import {
  blobPath,
  offerPath,
  readEndpoint,
  writeEndpoint,
} from '../dist/store.js';

test('readEndpoint enforces fatal UTF-8, valid HTTPS URLs without userinfo/control chars, and store path helpers reject non-string ids', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'knolo-exchange-store-'));
  try {
    // Valid endpoint round-trips cleanly.
    await writeEndpoint(dir, 'https://127.0.0.1:8443/');
    assert.equal(await readEndpoint(dir), 'https://127.0.0.1:8443');

    const epFile = path.join(dir, 'endpoint.json');

    // Malformed HTTPS URLs, userinfo, and control characters fail closed.
    for (const badUrl of [
      'https://',
      'https://user:pass@127.0.0.1:8443',
      'https://127.0.0.1:8443/\r\nX-Test: 1',
      'https://not a host',
    ]) {
      await writeFile(epFile, JSON.stringify({ url: badUrl }), 'utf8');
      await assert.rejects(() => readEndpoint(dir), /url must be https/i);
    }

    // Invalid UTF-8 bytes fail closed.
    await writeFile(
      epFile,
      Buffer.from([
        0x7b, 0x22, 0x75, 0x72, 0x6c, 0x22, 0x3a, 0x22, 0xff, 0x22, 0x7d,
      ])
    );
    await assert.rejects(() => readEndpoint(dir));

    // Non-string ids with forged toString() fail closed.
    assert.throws(
      () => blobPath(dir, { toString: () => 'a'.repeat(64) }),
      /Malformed V5 exchange sha256/i
    );
    assert.throws(
      () => offerPath(dir, { toString: () => `sha256-${'a'.repeat(64)}` }),
      /Malformed V5 exchange offer id/i
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
