import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  createKnowledgeImageV5,
  mountKnowledgeImageV5,
  verifyKnoloReceiptBundleV1,
} from '@knolo/core';
import {
  adoptExchangeReceipt,
  contentCachePath,
  exportExchangeDirectory,
  importExchangeDirectory,
  inspectExchangeReceipt,
  loadExchangeConfig,
} from '@knolo/exchange';

const here = (file) => fileURLToPath(new URL(file, import.meta.url));
const fixture = '../windows-node-ci-pack/verification/';
const image = here(fixture + 'skills.v5');
const query = JSON.parse(readFileSync(here(fixture + 'search.receipt.json')));
const now = 1_800_000_000_000;
const review = JSON.parse(readFileSync(here('review.json')));
const release = JSON.parse(readFileSync(here('release.json')));

function workspace(t) {
  const root = mkdtempSync(join(tmpdir(), 'knolo-team-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return (name) => join(root, name);
}

function host(file, principal, policy, peer) {
  const config = file(principal + '.json');
  const identity = (id) => ({ principal: id, keyId: id + '-1' });
  const data = {
    identity: {
      ...identity(principal),
      privateKeyPath: principal + '.pem',
      keyringPath: 'keyring.json',
    },
    listen: '127.0.0.1:0',
    tls: { cert: 'unused.crt', key: 'unused.key' },
    store: principal + '-store',
    peers: peer
      ? { [peer]: { ...identity(peer), url: 'https://127.0.0.1:9' } }
      : {},
    policy,
  };
  writeFileSync(config, JSON.stringify(data));
  return config;
}

test('check real config against a separate preset without any keys', (t) => {
  const file = workspace(t);
  function check(policy, status, field, preset = here('review.json')) {
    const config = host(file, 'editor', policy);
    const before = readFileSync(config);
    const result = spawnSync(
      process.execPath,
      [here('check.mjs'), preset, config],
      { encoding: 'utf8', timeout: 15000 }
    );
    assert.equal(result.status, status, result.stderr);
    assert.deepEqual(readFileSync(config), before);
    if (status) {
      assert.equal(result.stdout, '');
      assert.ok(result.stderr.includes(field));
      assert.doesNotMatch(result.stderr, /editor|writer-a|writer-b|\.pem/);
    }
  }
  const changed = (fields) => ({
    ...review,
    receive: { ...review.receive, ...fields },
  });
  check(changed({ senders: ['writer-b', 'writer-a'] }), 0);
  check(changed({ senders: ['writer-a'] }), 1, 'senders');
  check(changed({ senders: ['writer-a', 'writer-b', 'reader'] }), 1, 'senders');
  check(changed({ namespaces: [] }), 1, 'namespaces');
  check(changed({ maxBytes: 1048577 }), 1, 'maxBytes');
  check({ ...review, adopt: 'allow' }, 1, 'adopt');
  const invalid = file('bad.json');
  writeFileSync(invalid, JSON.stringify(changed({ namespaces: [] })));
  check(review, 2, 'preset', invalid);
  writeFileSync(invalid, JSON.stringify(changed({ senders: ['bad name'] })));
  check(review, 2, 'preset', invalid);
  check({ ...review, adopt: 'typo' }, 2, 'config');
  check(release, 0, undefined, here('release.json'));
});

test('only the approved edition reaches a new store after two signed handoffs', async (t) => {
  const file = workspace(t);
  const keys = ['writer-a', 'editor', 'reader'].map((principal) => {
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    writeFileSync(
      file(principal + '.pem'),
      privateKey.export({ type: 'pkcs8', format: 'pem' }),
      { flag: 'wx', mode: 0o600 }
    );
    const { x } = publicKey.export({ format: 'jwk' });
    return {
      principal,
      keyId: principal + '-1',
      publicKey: Buffer.from(x, 'base64url').toString('base64'),
    };
  });
  writeFileSync(file('keyring.json'), JSON.stringify({ keys }));
  const writer = loadExchangeConfig(host(file, 'writer-a', review, 'editor'));
  const editor = loadExchangeConfig(host(file, 'editor', review, 'reader'));
  const reader = loadExchangeConfig(host(file, 'reader', release));
  const send = (by, to, name, namespace, imagePath = image) =>
    exportExchangeDirectory(by, {
      to,
      imagePath,
      outDir: file(name),
      now,
      namespace,
    });
  const receive = (at, offer) =>
    importExchangeDirectory(at, {
      directory: offer.directory,
      now,
      homeDir: file(at.identity.principal),
    });

  const draft = await send(writer, 'editor', 'draft', 'ci.review');
  const accepted = await receive(editor, draft);
  const approved = readFileSync(accepted.cachePath);
  assert.ok(verifyKnoloReceiptBundleV1(query, approved).ok);

  const wrong = await send(
    editor,
    'reader',
    'wrong',
    'ci.review',
    accepted.cachePath
  );
  await assert.rejects(receive(reader, wrong), /policy denied/);
  const unlabeled = await send(editor, 'reader', 'unlabeled');
  await assert.rejects(receive(reader, unlabeled), /policy denied/);
  const direct = loadExchangeConfig(host(file, 'writer-a', review, 'reader'));
  const fromWriter = await send(direct, 'reader', 'direct', 'ci.release');
  await assert.rejects(receive(reader, fromWriter), /policy denied/);

  assert.equal(
    existsSync(contentCachePath(file('reader'), draft.sha256)),
    false
  );

  // A permitted publisher can also send a different edition. The recipient
  // independently holds the query receipt for the approved one.
  const storePath = file('active.knolo');
  const next = createKnowledgeImageV5({
    baseImage: mountKnowledgeImageV5(approved),
    objects: [
      {
        kind: 'chunk',
        bytes: Buffer.from('Revision pending review'),
        meta: {},
      },
    ],
  });
  writeFileSync(file('next.v5'), next.bytes);
  const later = await send(
    editor,
    'reader',
    'later',
    'ci.release',
    file('next.v5')
  );
  // Simulate a separate operator in this test only. Both paths use the same
  // receipt lookup and edition check, even when adoption is allowed.
  const operator = { ...reader, policy: { ...reader.policy, adopt: 'allow' } };
  async function adoptReviewed(config, receiptId, offerId) {
    const homeDir = file('reader');
    const receipt = await inspectExchangeReceipt(
      homeDir,
      receiptId,
      config,
      now
    );
    assert.equal(receipt.sender, 'editor');
    assert.equal(receipt.offerId, offerId);
    const cached = readFileSync(contentCachePath(homeDir, receipt.sha256));
    const report = verifyKnoloReceiptBundleV1(query, cached);
    assert.equal(report.stateRoot, receipt.stateRoot);
    return adoptExchangeReceipt(config, { receiptId, storePath, now, homeDir });
  }

  const held = await receive(reader, later);
  assert.notEqual(held.sha256, query.pack.byteSha256);
  await assert.rejects(
    adoptReviewed(operator, held.receiptId, later.offerId),
    /byte digest/
  );
  assert.equal(existsSync(storePath), false);

  const sent = await send(
    editor,
    'reader',
    'released',
    'ci.release',
    accepted.cachePath
  );
  const result = await receive(reader, sent);
  assert.notEqual(sent.offerId, draft.offerId);
  assert.equal(result.sha256, query.pack.byteSha256);
  assert.deepEqual(readFileSync(result.cachePath), approved);

  await assert.rejects(
    adoptReviewed(reader, result.receiptId, sent.offerId),
    /adopt is deny/
  );
  assert.equal(existsSync(storePath), false);
  const adopted = await adoptReviewed(operator, result.receiptId, sent.offerId);
  assert.equal(adopted.relation, 'created');
  assert.equal(adopted.stateRoot, query.pack.stateRoot);
  assert.deepEqual(readFileSync(storePath), approved);
  assert.equal(reader.policy.adopt, 'deny');
});
