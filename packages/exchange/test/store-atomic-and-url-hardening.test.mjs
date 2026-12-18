import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import test from 'node:test';
import { endpointPath } from '../dist/paths.js';
import {
  blobPath,
  decisionPath,
  offerPath,
  readEndpoint,
  servedPath,
  writeBytesAtomic,
  writeEndpoint,
} from '../dist/store.js';

const HEX = 'a'.repeat(64);
const SHA_ID = `sha256-${HEX}`;

test('store path helpers reject blank/NUL store paths and accept valid paths', () => {
  for (const badStore of ['', '   ', '/tmp/store\0bad', null, 42]) {
    assert.throws(() => blobPath(badStore, HEX), /Malformed V5 exchange store path/);
    assert.throws(() => offerPath(badStore, SHA_ID), /Malformed V5 exchange store path/);
    assert.throws(() => decisionPath(badStore, SHA_ID), /Malformed V5 exchange store path/);
    assert.throws(() => servedPath(badStore, SHA_ID), /Malformed V5 exchange store path/);
  }
  assert.ok(blobPath('/tmp/store', HEX).endsWith(`${HEX}.knolo`));
  assert.ok(offerPath('/tmp/store', SHA_ID).endsWith(`${SHA_ID}.cbor`));
});

test('writeBytesAtomic handles concurrent writes without temp-file collisions and writeEndpoint/readEndpoint reject query, fragment, and whitespace URLs while preserving BOM reads', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-exchange-store-'));
  try {
    const target = path.join(dir, 'concurrent.bin');
    await Promise.all(
      Array.from({ length: 8 }, (_, index) =>
        writeBytesAtomic(target, new Uint8Array([index]))
      )
    );
    const bytes = await readFile(target);
    assert.equal(bytes.length, 1);
    const leftover = (await readdir(dir)).filter((name) =>
      name.endsWith('.tmp')
    );
    assert.deepEqual(leftover, []);

    for (const badUrl of [
      'https://',
      'https://user:pass@127.0.0.1:8443',
      'https://127.0.0.1:8443?q=1',
      'https://127.0.0.1:8443#frag',
      ' https://127.0.0.1:8443',
      'https://127.0.0.1:8443\n',
      'http://127.0.0.1:8443',
    ]) {
      await assert.rejects(
        () => writeEndpoint(dir, badUrl),
        /endpoint url must be https/
      );
      await writeFile(endpointPath(dir), JSON.stringify({ url: badUrl }), 'utf8');
      await assert.rejects(
        () => readEndpoint(dir),
        /endpoint url must be https/
      );
    }

    await writeEndpoint(dir, 'https://127.0.0.1:8443///');
    assert.equal(await readEndpoint(dir), 'https://127.0.0.1:8443');

    // BOM-prefixed endpoint.json still parses cleanly.
    await writeFile(
      endpointPath(dir),
      `\uFEFF${JSON.stringify({ url: 'https://127.0.0.1:8443/' })}`,
      'utf8'
    );
    assert.equal(await readEndpoint(dir), 'https://127.0.0.1:8443');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
