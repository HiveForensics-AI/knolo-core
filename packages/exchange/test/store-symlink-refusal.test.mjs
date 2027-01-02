import assert from 'node:assert/strict';
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  offerPath,
  readEndpoint,
  readOfferFile,
  writeEndpoint,
} from '../dist/store.js';

test('W8-BUG-02: readEndpoint and readOfferFile refuse symlinked files and directories', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'knolo-w8-store-'));
  try {
    const store = path.join(root, 'store');
    mkdirSync(path.join(store, 'offers'), { recursive: true });

    const outsideEndpoint = path.join(root, 'outside-endpoint.json');
    writeFileSync(
      outsideEndpoint,
      JSON.stringify({ url: 'https://evil.example:9999' })
    );
    const outsideOffer = path.join(root, 'outside-offer.cbor');
    const outsideBytes = new Uint8Array([0xa1, 0x61, 0x61, 0x01, 0x42, 0x99]);
    writeFileSync(outsideOffer, outsideBytes);

    const offerId = `sha256-${'ab'.repeat(32)}`;
    const endpointFile = path.join(store, 'endpoint.json');
    const targetOfferFile = offerPath(store, offerId);

    // Symlink refusal checks
    let canSymlink = true;
    try {
      symlinkSync(outsideEndpoint, endpointFile);
      symlinkSync(outsideOffer, targetOfferFile);
    } catch {
      canSymlink = false;
    }

    if (canSymlink) {
      await assert.rejects(
        () => readEndpoint(store),
        /endpoint file must be a regular file/i
      );
      await assert.rejects(
        () => readOfferFile(store, offerId),
        /offer must be a regular file/i
      );
      rmSync(endpointFile, { force: true });
      rmSync(targetOfferFile, { force: true });
    }

    // Directory placed at target path must also be refused
    mkdirSync(endpointFile);
    mkdirSync(targetOfferFile);
    await assert.rejects(
      () => readEndpoint(store),
      /endpoint file must be a regular file/i
    );
    await assert.rejects(
      () => readOfferFile(store, offerId),
      /offer must be a regular file/i
    );
    rmSync(endpointFile, { recursive: true, force: true });
    rmSync(targetOfferFile, { recursive: true, force: true });

    // Valid regular files continue to work cleanly
    await writeEndpoint(store, 'https://peer.example:8443/');
    assert.equal(await readEndpoint(store), 'https://peer.example:8443');
    writeFileSync(targetOfferFile, outsideBytes);
    assert.deepEqual(await readOfferFile(store, offerId), outsideBytes);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
