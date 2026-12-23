import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '@knolo/core';
import {
  createBoundedExcerpt,
  createCompositionRecord,
} from '../../core/dist/composition/index.js';
import { runComposeCli } from '../bin/compose.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const cliBin = path.resolve(__dirname, '..', 'bin', 'knolo.mjs');

test('compose attest verify rejects non-base64 public keys, empty byte arrays, and malformed keyring entries', async (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-compose-keys-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const attPath = path.join(dir, 'att.json');
  writeFileSync(
    attPath,
    JSON.stringify({
      format: 'composition-attestation-1',
      version: 1,
      compositionRoot: 'sha256-' + 'a'.repeat(64),
      attestationRoot: 'sha256-' + 'b'.repeat(64),
    })
  );

  const badPubKey = path.join(dir, 'bad-pub.json');
  writeFileSync(badPubKey, JSON.stringify({ publicKey: '!!!not-base64!!!' }));
  await assert.rejects(
    () => runComposeCli('attest', ['verify', attPath, '--public-key', badPubKey]),
    /Expected valid base64/
  );

  const badKeyring = path.join(dir, 'bad-keyring.json');
  writeFileSync(
    badKeyring,
    JSON.stringify({
      version: 1,
      sequence: 1,
      keys: [{ keyId: 'k1', publicKey: [-1, 999, 0] }],
    })
  );
  await assert.rejects(
    () => runComposeCli('attest', ['verify', attPath, '--keyring', badKeyring]),
    /Keyring key publicKey must be valid base64 or bytes/
  );

  const emptyKeyring = path.join(dir, 'empty-keyring.json');
  writeFileSync(
    emptyKeyring,
    JSON.stringify({
      version: 1,
      sequence: 1,
      keys: [{ keyId: 'k1', publicKey: [] }],
    })
  );
  await assert.rejects(
    () => runComposeCli('attest', ['verify', attPath, '--keyring', emptyKeyring]),
    /Keyring key publicKey must be valid base64 or bytes/
  );

  const nullKeyring = path.join(dir, 'null-keyring.json');
  writeFileSync(
    nullKeyring,
    JSON.stringify({ version: 1, sequence: 1, keys: [null] })
  );
  await assert.rejects(
    () => runComposeCli('attest', ['verify', attPath, '--keyring', nullKeyring]),
    /Keyring entries must be objects/
  );
});

test('compose query rejects invalid UTF-8 bytes in bundled excerpt JSON instead of substituting U+FFFD', async (t) => {
  const bundleDir = mkdtempSync(path.join(os.tmpdir(), 'knolo-compose-utf8-'));
  t.after(() => rmSync(bundleDir, { recursive: true, force: true }));

  const image = createKnowledgeImageV5({
    actor: 'test',
    objects: [
      {
        kind: 'chunk',
        bytes: Buffer.from('alpha evidence line'),
        meta: { source: 'a.txt' },
      },
    ],
  });
  const createdExcerpt = createBoundedExcerpt({
    image: image.bytes,
    objectIds: [image.objects[0].id],
  });
  const { record } = createCompositionRecord({
    host: { kind: 'none' },
    availability: 'material',
    members: [
      {
        alias: 'e1',
        kind: 'excerpt',
        excerptRoot: createdExcerpt.excerpt.excerptRoot,
        parentStateRoot: createdExcerpt.excerpt.parent.stateRoot,
        parentObjectRoot: createdExcerpt.excerpt.parent.objectRoot,
        parentCommitDigest: createdExcerpt.excerpt.parent.commitDigest,
        inclusion: createdExcerpt.excerpt.inclusion,
      },
    ],
  });

  const badExcerpt = Buffer.concat([
    Buffer.from('{"bad":"'),
    Buffer.from([0xff, 0xfe]),
    Buffer.from('"}'),
  ]);
  const excerptSha = `sha256-${createHash('sha256').update(badExcerpt).digest('hex')}`;
  writeFileSync(path.join(bundleDir, 'ex.json'), badExcerpt);
  writeFileSync(
    path.join(bundleDir, 'bundle.json'),
    JSON.stringify({
      members: [{ alias: 'e1', kind: 'excerpt', path: 'ex.json' }],
      files: [{ path: 'ex.json', sha256: excerptSha }],
    })
  );
  writeFileSync(
    path.join(bundleDir, 'composition.json'),
    JSON.stringify(record)
  );

  await assert.rejects(
    () => runComposeCli('compose', ['query', '--composition', bundleDir]),
    /COMPOSITION_INPUT_NOT_UTF8/
  );
});

test('compose cacheFile uses bounded regular-file reads instead of raw readFileSync', (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'knolo-compose-cache-read-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const image = createKnowledgeImageV5({
    actor: 'test',
    objects: [
      {
        kind: 'chunk',
        bytes: Buffer.from('cached evidence body'),
        meta: { source: 'cache.txt' },
      },
    ],
  });
  const { record } = createCompositionRecord({
    host: { kind: 'none' },
    availability: 'material',
    members: [{ alias: 'm1', kind: 'v5-image', bytes: image.bytes }],
  });
  const memberHex = record.members[0].sha256.slice('sha256-'.length);

  const fakeHome = path.join(root, 'home');
  const cacheEntry = path.join(
    fakeHome,
    '.knolo',
    'cache',
    'sha256',
    `${memberHex}.knolo`
  );
  // Make the cached path a directory so unguarded readFileSync throws raw EISDIR,
  // whereas readBounded() fails closed with KAR_INPUT_NOT_A_FILE.
  mkdirSync(cacheEntry, { recursive: true });

  const bundleDir = path.join(root, 'bundle');
  mkdirSync(bundleDir, { recursive: true });
  writeFileSync(
    path.join(bundleDir, 'bundle.json'),
    JSON.stringify({ members: [], files: [] })
  );
  writeFileSync(
    path.join(bundleDir, 'composition.json'),
    JSON.stringify(record)
  );

  const res = spawnSync(
    process.execPath,
    [cliBin, 'compose', 'query', '--composition', bundleDir, '--question', 'cached'],
    {
      encoding: 'utf8',
      env: { ...process.env, HOME: fakeHome, USERPROFILE: fakeHome },
    }
  );
  assert.notEqual(res.status, 0);
  assert.match(res.stderr + res.stdout, /KAR_INPUT_NOT_A_FILE/);
});
