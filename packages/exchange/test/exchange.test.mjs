import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createServer, request as httpsRequest } from 'node:https';
import { isIP } from 'node:net';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  createKnowledgeExchangeDecisionV1,
  createKnowledgeImageV5,
  decodeKnowledgeExchangeOfferV1,
  decodeKnowledgeExchangeReceiptV1,
  describeKnowledgeExchangeArtifactV1,
  encodeKnowledgeExchangeDecisionV1,
  encodeKnowledgeExchangeReceiptV1,
  signKnowledgeExchangeDecisionWithEd25519,
} from '@knolo/core';
import { loadExchangeIdentity } from '../dist/identity.js';
import { httpsJson, requestHostname } from '../dist/http.js';
import {
  adoptExchangeReceipt,
  contentCachePath,
  evaluateReceivePolicy,
  exportExchangeDirectory,
  importExchangeDirectory,
  inspectExchangeReceipt,
  loadExchangeConfig,
  peerByName,
  loadRelayConfig,
  publishExchangeOffer,
  pullExchangeOffer,
  startExchangeRelay,
  startExchangeServer,
  sweepRelay,
} from '../dist/index.js';

const NOW = 1_700_000_000_000;
const KEYRING_ROOT = `sha256-${'ab'.repeat(32)}`;

let fixture;

test.before(async () => {
  fixture = await createFixture();
});

test.after(() => {
  if (fixture) rmSync(fixture.root, { recursive: true, force: true });
});

test('config stays on deny, https, and knowledge images', () => {
  const dir = path.join(fixture.root, 'config');
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'exchange.json');
  writeFileSync(file, JSON.stringify(configDocument(dir, {})));
  const loaded = loadExchangeConfig(file);
  assert.equal(loaded.policy.adopt, 'deny');
  assert.equal(loaded.listen.port, 0);

  writeFileSync(
    file,
    JSON.stringify(
      configDocument(dir, {
        policy: { ...configDocument(dir, {}).policy, adopt: 'allow' },
      })
    )
  );
  assert.equal(loadExchangeConfig(file).policy.adopt, 'allow');

  writeFileSync(
    file,
    JSON.stringify(
      configDocument(dir, {
        policy: { ...configDocument(dir, {}).policy, adopt: 'later' },
      })
    )
  );
  assert.throws(() => loadExchangeConfig(file), /adopt must be allow or deny/);

  const skill = configDocument(dir, {});
  skill.policy.receive.kinds = ['knowledge-image', 'skill'];
  writeFileSync(file, JSON.stringify(skill));
  assert.throws(() => loadExchangeConfig(file), /knowledge-image/);

  const open = configDocument(dir, {});
  open.listen = '0.0.0.0:0';
  writeFileSync(file, JSON.stringify(open));
  assert.throws(() => loadExchangeConfig(file), /adminToken/);
  open.adminToken = 'local-admin';
  writeFileSync(file, JSON.stringify(open));
  assert.equal(loadExchangeConfig(file).adminToken, 'local-admin');

  const httpPeer = configDocument(dir, {});
  httpPeer.peers['agent-b'].url = 'http://127.0.0.1:9';
  writeFileSync(file, JSON.stringify(httpPeer));
  assert.throws(() => loadExchangeConfig(file), /https/);

  const renamed = configDocument(dir, {});
  renamed.peers['agent-b'].principal = 'agent-c';
  writeFileSync(file, JSON.stringify(renamed));
  assert.throws(() => loadExchangeConfig(file), /principal/);

  const nobody = configDocument(dir, {});
  nobody.policy.receive.senders = [];
  writeFileSync(file, JSON.stringify(nobody));
  assert.throws(() => loadExchangeConfig(file), /senders/);
});

test('a directory handoff caches a verified image and refuses a bad copy', async () => {
  const dir = path.join(fixture.root, 'filesystem');
  mkdirSync(dir, { recursive: true });
  const senderFile = path.join(dir, 'sender.json');
  writeFileSync(
    senderFile,
    JSON.stringify(
      hostConfig({
        principal: 'agent-a',
        peerName: 'agent-b',
        peerUrl: 'https://127.0.0.1:9',
        store: path.join(dir, 'sender-store'),
        senders: ['agent-b'],
        maxBytes: 10_000_000,
      })
    )
  );
  const recipientFile = path.join(dir, 'recipient.json');
  writeFileSync(
    recipientFile,
    JSON.stringify(
      hostConfig({
        principal: 'agent-b',
        peerName: 'agent-a',
        peerUrl: 'https://127.0.0.1:9',
        store: path.join(dir, 'recipient-store'),
        senders: ['agent-a'],
        maxBytes: 10_000_000,
      })
    )
  );
  const image = imageBytes('offline-contract');
  const imagePath = path.join(dir, 'knowledge.knolo');
  writeFileSync(imagePath, image);
  const exported = await exportExchangeDirectory(
    loadExchangeConfig(senderFile),
    {
      imagePath,
      to: 'agent-b',
      outDir: path.join(dir, 'handoff'),
      now: NOW,
    }
  );
  assert.equal(existsSync(path.join(exported.directory, 'offer.cbor')), true);
  assert.deepEqual(
    readFileSync(path.join(exported.directory, `${exported.sha256}.knolo`)),
    Buffer.from(image)
  );
  assert.equal(existsSync(path.join(dir, 'sender-store')), false);

  const home = path.join(dir, 'home');
  const imported = await importExchangeDirectory(
    loadExchangeConfig(recipientFile),
    { directory: exported.directory, now: NOW, homeDir: home }
  );
  assert.deepEqual(readFileSync(imported.cachePath), Buffer.from(image));
  assert.equal(imported.sha256, exported.sha256);
  assert.equal(imported.stateRoot, exported.stateRoot);
  assert.equal(existsSync(path.join(home, 'knolo.lock.json')), false);
  const receipt = await inspectExchangeReceipt(home, imported.receiptId);
  assert.equal(receipt.role, 'recipient');
  assert.equal(receipt.decision, 'accept');
  assert.equal(receipt.verification, 'verified');

  const flipped = path.join(dir, 'flipped');
  cpSync(exported.directory, flipped, { recursive: true });
  const flippedFile = path.join(flipped, `${exported.sha256}.knolo`);
  const flippedBytes = readFileSync(flippedFile);
  flippedBytes[flippedBytes.length - 1] ^= 0xff;
  writeFileSync(flippedFile, flippedBytes);
  const flippedHome = path.join(dir, 'flipped-home');
  await assert.rejects(
    () =>
      importExchangeDirectory(loadExchangeConfig(recipientFile), {
        directory: flipped,
        now: NOW,
        homeDir: flippedHome,
      }),
    /artifact digest mismatch/
  );
  assert.equal(existsSync(path.join(flippedHome, 'cache')), false);
  assert.equal(existsSync(path.join(flippedHome, 'exchange')), false);

  const mismatchFile = path.join(dir, 'mismatch.json');
  writeFileSync(
    mismatchFile,
    JSON.stringify(
      hostConfig({
        principal: 'agent-c',
        peerName: 'agent-a',
        peerUrl: 'https://127.0.0.1:9',
        store: path.join(dir, 'mismatch-store'),
        senders: ['agent-a'],
        maxBytes: 10_000_000,
      })
    )
  );
  const mismatchHome = path.join(dir, 'mismatch-home');
  await assert.rejects(
    () =>
      importExchangeDirectory(loadExchangeConfig(mismatchFile), {
        directory: exported.directory,
        now: NOW,
        homeDir: mismatchHome,
      }),
    /recipient mismatch/
  );
  assert.equal(existsSync(path.join(mismatchHome, 'cache')), false);
  assert.equal(existsSync(path.join(mismatchHome, 'exchange')), false);
});

test('adopt creates a store, fast-forwards, and refuses deny or divergence', async () => {
  const dir = path.join(fixture.root, 'adopt');
  mkdirSync(dir, { recursive: true });
  const sender = loadExchangeConfig(
    writeJson(
      path.join(dir, 'sender.json'),
      hostConfig({
        principal: 'agent-a',
        peerName: 'agent-b',
        peerUrl: 'https://127.0.0.1:9',
        store: path.join(dir, 'sender-store'),
        senders: ['agent-b'],
        maxBytes: 10_000_000,
      })
    )
  );
  const allowFile = writeJson(
    path.join(dir, 'allow.json'),
    hostConfig({
      principal: 'agent-b',
      peerName: 'agent-a',
      peerUrl: 'https://127.0.0.1:9',
      store: path.join(dir, 'allow-store'),
      senders: ['agent-a'],
      maxBytes: 10_000_000,
      adopt: 'allow',
    })
  );
  const denyFile = writeJson(
    path.join(dir, 'deny.json'),
    hostConfig({
      principal: 'agent-b',
      peerName: 'agent-a',
      peerUrl: 'https://127.0.0.1:9',
      store: path.join(dir, 'deny-store'),
      senders: ['agent-a'],
      maxBytes: 10_000_000,
    })
  );
  const allow = loadExchangeConfig(allowFile);
  const deny = loadExchangeConfig(denyFile);
  const base = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('adopt-base'),
        meta: {},
      },
    ],
  });
  const child = createKnowledgeImageV5({
    baseImage: base,
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('adopt-child'),
        meta: {},
      },
    ],
  });
  const other = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('adopt-other'),
        meta: {},
      },
    ],
  });

  async function handoff(image, label) {
    const imagePath = path.join(dir, `${label}.knolo`);
    writeFileSync(imagePath, image.bytes);
    const exported = await exportExchangeDirectory(sender, {
      imagePath,
      to: 'agent-b',
      outDir: path.join(dir, `${label}-out`),
      now: NOW,
    });
    const homeDir = path.join(dir, `${label}-home`);
    const imported = await importExchangeDirectory(allow, {
      directory: exported.directory,
      now: NOW,
      homeDir,
    });
    return {
      homeDir,
      receiptId: imported.receiptId,
      cachePath: imported.cachePath,
    };
  }

  const stores = path.join(dir, 'stores');
  const denied = await handoff(base, 'denied');
  const denyStore = path.join(stores, 'missing-parent', 'store.knolo');
  await assert.rejects(
    () =>
      adoptExchangeReceipt(deny, {
        receiptId: denied.receiptId,
        storePath: denyStore,
        homeDir: denied.homeDir,
        now: NOW,
      }),
    /adopt is deny/
  );
  assert.equal(existsSync(path.join(stores, 'missing-parent')), false);

  const skill = await handoff(base, 'skill');
  writeFileSync(skill.cachePath, Buffer.from('skill-archive'));
  const skillStore = path.join(stores, 'skill.knolo');
  await assert.rejects(
    () =>
      adoptExchangeReceipt(allow, {
        receiptId: skill.receiptId,
        storePath: skillStore,
        homeDir: skill.homeDir,
        now: NOW,
      }),
    /size mismatch|digest mismatch|failed to mount/
  );
  assert.equal(existsSync(skillStore), false);

  const created = await handoff(base, 'created');
  const createdStore = path.join(stores, 'created.knolo');
  const made = await adoptExchangeReceipt(allow, {
    receiptId: created.receiptId,
    storePath: createdStore,
    homeDir: created.homeDir,
    now: NOW,
  });
  assert.equal(made.relation, 'created');
  assert.equal(made.stateRoot, base.stateRoot);
  assert.deepEqual(readFileSync(createdStore), Buffer.from(base.bytes));
  const again = await adoptExchangeReceipt(allow, {
    receiptId: created.receiptId,
    storePath: createdStore,
    homeDir: created.homeDir,
    now: NOW,
  });
  assert.equal(again.relation, 'equal');
  assert.deepEqual(readFileSync(createdStore), Buffer.from(base.bytes));

  const ahead = await handoff(child, 'ahead');
  const aheadStore = path.join(stores, 'ahead.knolo');
  writeFileSync(aheadStore, base.bytes);
  const forwarded = await adoptExchangeReceipt(allow, {
    receiptId: ahead.receiptId,
    storePath: aheadStore,
    homeDir: ahead.homeDir,
    now: NOW,
  });
  assert.equal(forwarded.relation, 'remote-ahead');
  assert.equal(forwarded.stateRoot, child.stateRoot);
  assert.deepEqual(readFileSync(aheadStore), Buffer.from(child.bytes));

  const diverged = await handoff(other, 'diverged');
  const divergedStore = path.join(stores, 'diverged.knolo');
  writeFileSync(divergedStore, base.bytes);
  const before = readFileSync(divergedStore);
  await assert.rejects(
    () =>
      adoptExchangeReceipt(allow, {
        receiptId: diverged.receiptId,
        storePath: divergedStore,
        homeDir: diverged.homeDir,
        now: NOW,
      }),
    /diverged/
  );
  assert.deepEqual(readFileSync(divergedStore), before);
  assert.equal(
    describeKnowledgeExchangeArtifactV1(new Uint8Array(before)).stateRoot,
    base.stateRoot
  );

  const behind = await handoff(base, 'behind');
  const localStore = path.join(stores, 'local.knolo');
  writeFileSync(localStore, child.bytes);
  const beforeLocal = readFileSync(localStore);
  await assert.rejects(
    () =>
      adoptExchangeReceipt(allow, {
        receiptId: behind.receiptId,
        storePath: localStore,
        homeDir: behind.homeDir,
        now: NOW,
      }),
    /local-ahead/
  );
  assert.deepEqual(readFileSync(localStore), beforeLocal);
});

test('receive policy separates sender, size, and namespace', () => {
  const policy = {
    senders: ['agent-a'],
    kinds: ['knowledge-image'],
    maxBytes: 100,
    namespaces: ['contracts'],
  };
  const offer = {
    sender: 'agent-a',
    artifactKind: 'knowledge-image',
    sizeBytes: 40,
    namespace: 'contracts',
  };
  assert.equal(evaluateReceivePolicy(policy, offer).ok, true);
  assert.equal(
    evaluateReceivePolicy(policy, { ...offer, sender: 'agent-z' }).ok,
    false
  );
  assert.equal(
    evaluateReceivePolicy(policy, { ...offer, sizeBytes: 101 }).ok,
    false
  );
  assert.equal(
    evaluateReceivePolicy(policy, { ...offer, namespace: undefined }).ok,
    false
  );
  assert.equal(
    evaluateReceivePolicy(
      { ...policy, namespaces: [] },
      { ...offer, namespace: undefined }
    ).ok,
    true
  );
});

test('a warm cache skips a bad blob and a corrupt cache waits for a verified download', async () => {
  const started = await boot('cache-reuse');
  try {
    const image = imageBytes('cache-reuse');
    const first = await publish(started, image, 'first');
    const home = path.join(started.dir, 'recipient');
    const pulled = await pull(started, first, { home: 'recipient' });
    const second = await publish(started, image, 'second');
    assert.notEqual(second.offerId, first.offerId);
    writeFileSync(
      path.join(started.store, 'blobs', `${first.described.sha256}.knolo`),
      Buffer.from('garbage-blob')
    );
    const again = await pull(started, second, { home: 'recipient' });
    assert.equal(again.sha256, first.described.sha256);
    assert.notEqual(again.receiptId, pulled.receiptId);
    assert.deepEqual(
      readFileSync(
        path.join(home, 'cache', 'sha256', `${first.described.sha256}.knolo`)
      ),
      Buffer.from(image)
    );
    assert.equal(existsSync(path.join(home, 'knolo.lock.json')), false);
  } finally {
    await started.close();
  }

  const broken = await boot('cache-broken', { truncateAfter: 16 });
  try {
    const image = imageBytes('cache-broken');
    const offered = await publish(broken, image, 'broken');
    const cache = path.join(
      broken.dir,
      'broken-home',
      'cache',
      'sha256',
      `${offered.described.sha256}.knolo`
    );
    mkdirSync(path.dirname(cache), { recursive: true });
    const garbage = Buffer.from('corrupt-cache');
    writeFileSync(cache, garbage);
    await assert.rejects(
      () => pull(broken, offered, { home: 'broken-home' }),
      /interrupted/
    );
    assert.deepEqual(readFileSync(cache), garbage);
    assert.equal(
      existsSync(
        path.join(broken.dir, 'broken-home', 'exchange', 'offers.json')
      ),
      false
    );
  } finally {
    await broken.close();
  }

  const healed = await boot('cache-healed');
  try {
    const image = imageBytes('cache-healed');
    const offered = await publish(healed, image, 'healed');
    const cache = path.join(
      healed.dir,
      'healed-home',
      'cache',
      'sha256',
      `${offered.described.sha256}.knolo`
    );
    mkdirSync(path.dirname(cache), { recursive: true });
    writeFileSync(cache, Buffer.from('corrupt-cache'));
    const pulled = await pull(healed, offered, { home: 'healed-home' });
    assert.deepEqual(readFileSync(pulled.cachePath), Buffer.from(image));
    assert.equal(pulled.sha256, offered.described.sha256);
  } finally {
    await healed.close();
  }
});

test('two hosts exchange images, refuse bad offers, and keep digests apart', async () => {
  const started = await boot('exchange');
  try {
    const imageA = imageBytes('alpha-contract');
    const imageB = imageBytes('beta-contract');
    const imageC = imageBytes('gamma-contract');
    const offeredA = await publish(started, imageA, 'a');
    const offeredB = await publish(started, imageB, 'b');
    const offeredC = await publish(started, imageC, 'c');
    assert.equal(decisionCount(started), 0);

    await assert.rejects(
      () =>
        pull(started, offeredA, { home: 'deny-sender', senders: ['agent-z'] }),
      /policy denied/
    );
    await assert.rejects(
      () => pull(started, offeredA, { home: 'deny-size', maxBytes: 1 }),
      /policy denied/
    );
    await assert.rejects(
      () =>
        pull(started, offeredA, {
          home: 'deny-recipient',
          principal: 'agent-c',
          keyId: 'agent-c-1',
        }),
      /recipient mismatch/
    );
    await assert.rejects(
      () => pull(started, offeredA, { home: 'expired', now: NOW + 300_000 }),
      /validity window/
    );
    await assert.rejects(
      () => pull(started, offeredA, { home: 'revoked', revokeSender: true }),
      /revoked/
    );
    assert.equal(decisionCount(started), 0);
    assert.equal(
      existsSync(path.join(started.dir, 'deny-sender', 'cache')),
      false
    );
    assert.equal(
      existsSync(path.join(started.dir, 'deny-size', 'exchange', 'partial')),
      false
    );

    const pulledA = await pull(started, offeredA, { home: 'recipient' });
    const pulledB = await pull(started, offeredB, { home: 'recipient' });
    assert.deepEqual(readFileSync(pulledA.cachePath), Buffer.from(imageA));
    assert.deepEqual(readFileSync(pulledB.cachePath), Buffer.from(imageB));
    assert.equal(pulledA.sha256, offeredA.described.sha256);
    assert.equal(pulledA.stateRoot, offeredA.described.stateRoot);
    assert.notEqual(pulledA.sha256, pulledB.sha256);
    assert.equal(
      existsSync(path.join(started.dir, 'recipient', 'knolo.lock.json')),
      false
    );
    assert.equal(
      filesUnder(started.dir).some(
        (file) => path.basename(file) === 'knolo.lock.json'
      ),
      false
    );

    const receipt = await inspectExchangeReceipt(
      path.join(started.dir, 'recipient'),
      pulledA.receiptId,
      started.senderConfig,
      NOW
    );
    assert.equal(receipt.role, 'recipient');
    assert.equal(receipt.verification, 'verified');
    assert.equal(receipt.policy, 'receive');
    assert.equal(receipt.sha256, offeredA.described.sha256);
    assert.equal(receipt.stateRoot, offeredA.described.stateRoot);

    const senderReceipts = await waitForFiles(
      path.join(started.senderHome, 'exchange', 'receipts'),
      '.cbor',
      2
    );
    const senderReceipt = await inspectExchangeReceipt(
      started.senderHome,
      senderReceipts[0].replace(/\.cbor$/, ''),
      started.senderConfig,
      NOW
    );
    assert.equal(senderReceipt.role, 'sender');
    assert.equal(senderReceipt.verification, 'verified');
    assert.equal(senderReceipt.policy, 'serve');

    await assert.rejects(
      () => pull(started, offeredA, { home: 'recipient' }),
      /replay/
    );
    assert.deepEqual(readFileSync(pulledA.cachePath), Buffer.from(imageA));

    const blobPath = path.join(
      started.store,
      'blobs',
      `${offeredC.described.sha256}.knolo`
    );
    const tampered = readFileSync(blobPath);
    tampered[tampered.length - 1] ^= 0xff;
    writeFileSync(blobPath, tampered);
    const servedBefore = fileCount(path.join(started.store, 'served'));
    await assert.rejects(
      () => pull(started, offeredC, { home: 'tamper' }),
      /artifact digest mismatch/
    );
    assert.equal(existsSync(path.join(started.dir, 'tamper', 'cache')), false);
    assert.equal(
      existsSync(
        path.join(
          started.dir,
          'tamper',
          'exchange',
          'partial',
          `${offeredC.offerId}.part`
        )
      ),
      false
    );
    assert.equal(fileCount(path.join(started.store, 'served')), servedBefore);
  } finally {
    await started.close();
  }
});

test('a truncated download resumes from the partial and a range does not count as served', async () => {
  const started = await boot('resume', { truncateAfter: 48 });
  try {
    const bytes = imageBytes('r'.repeat(400));
    assert.ok(bytes.length > 48);
    const offered = await publish(started, bytes, 'resume');
    await assert.rejects(
      () => pull(started, offered, { home: 'recipient' }),
      /interrupted/
    );
    const partial = path.join(
      started.dir,
      'recipient',
      'exchange',
      'partial',
      `${offered.offerId}.part`
    );
    assert.deepEqual(readFileSync(partial), Buffer.from(bytes.subarray(0, 48)));
    assert.equal(
      existsSync(path.join(started.dir, 'recipient', 'cache')),
      false
    );
    assert.equal(fileCount(path.join(started.store, 'served')), 0);

    const decision = readFileSync(
      path.join(
        started.store,
        'decisions',
        readdirSync(path.join(started.store, 'decisions'))[0]
      )
    );
    const ca = readFileSync(fixture.cert);
    const slice = await httpsGet(
      `${started.server.url}/v1/blobs/${offered.described.sha256}`,
      {
        ca,
        headers: {
          range: 'bytes=10-20',
          'knolo-decision': decision.toString('base64url'),
        },
      }
    );
    assert.equal(slice.status, 206);
    assert.deepEqual(slice.body, Buffer.from(bytes.subarray(10, 21)));
    const cut = await httpsGet(
      `${started.server.url}/v1/blobs/${offered.described.sha256}`,
      {
        ca,
        headers: {
          range: 'bytes=0-',
          'knolo-decision': decision.toString('base64url'),
        },
      }
    );
    assert.equal(cut.status, 206);
    assert.equal(cut.body.length, 48);
    assert.equal(cut.headers['content-range'], `bytes 0-47/${bytes.length}`);
    assert.deepEqual(cut.body, Buffer.from(bytes.subarray(0, 48)));
    assert.equal(fileCount(path.join(started.store, 'served')), 0);

    await started.close();
    const resumed = await startExchangeServer(started.senderConfig, {
      homeDir: started.senderHome,
      now: () => NOW,
    });
    started.server = resumed;
    started.recipientConfig.peers['agent-a'].url = resumed.url;
    const pulled = await pull(started, offered, { home: 'recipient' });
    assert.deepEqual(readFileSync(pulled.cachePath), Buffer.from(bytes));
    assert.equal(pulled.stateRoot, offered.described.stateRoot);
    assert.equal(existsSync(partial), false);
    assert.equal(fileCount(path.join(started.store, 'served')), 0);
    assert.equal(
      existsSync(path.join(started.dir, 'recipient', 'knolo.lock.json')),
      false
    );
    await assert.rejects(
      () => pull(started, offered, { home: 'recipient' }),
      /replay/
    );
  } finally {
    await started.close();
  }
});

test('concurrent pulls claim one offer and keep every accepted offer', async () => {
  const started = await boot('claim');
  try {
    const offeredA = await publish(
      started,
      imageBytes('claim-alpha'),
      'claim-a'
    );
    const offeredB = await publish(
      started,
      imageBytes('claim-beta'),
      'claim-b'
    );
    const home = path.join(started.dir, 'recipient');
    const raced = await Promise.allSettled([
      pull(started, offeredA, { home: 'recipient' }),
      pull(started, offeredA, { home: 'recipient' }),
    ]);
    const fulfilled = raced.filter((result) => result.status === 'fulfilled');
    const rejected = raced.filter((result) => result.status === 'rejected');
    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);
    assert.match(rejected[0].reason.message, /replay/);
    const index = JSON.parse(
      readFileSync(path.join(home, 'exchange', 'offers.json'), 'utf8')
    );
    assert.equal(typeof index[offeredA.offerId], 'string');
    assert.equal(
      existsSync(path.join(home, 'exchange', 'claims', offeredA.offerId)),
      true
    );

    const both = path.join(started.dir, 'both');
    const [left, right] = await Promise.all([
      pull(started, offeredA, { home: 'both' }),
      pull(started, offeredB, { home: 'both' }),
    ]);
    const bothIndex = JSON.parse(
      readFileSync(path.join(both, 'exchange', 'offers.json'), 'utf8')
    );
    assert.equal(bothIndex[offeredA.offerId], left.receiptId);
    assert.equal(bothIndex[offeredB.offerId], right.receiptId);
  } finally {
    await started.close();
  }
});

test('peer response bodies stop at the wire limit while streaming', async () => {
  const server = createServer(
    {
      cert: readFileSync(fixture.cert),
      key: readFileSync(fixture.key),
    },
    (_request, response) => {
      response.writeHead(200, { 'content-type': 'application/cbor' });
      const chunk = Buffer.alloc(256 * 1024, 7);
      const write = () => {
        if (response.destroyed || response.writableEnded) return;
        if (!response.write(chunk)) response.once('drain', write);
        else setImmediate(write);
      };
      write();
    }
  );
  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  try {
    await assert.rejects(
      () =>
        httpsJson(`https://127.0.0.1:${port}/v1/offers/stream`, {
          method: 'GET',
          caPath: fixture.cert,
        }),
      /size limit/
    );
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => {
      server.close(() => resolve());
    });
  }
});

test('a silent peer fails the pull, and a stalled download can be resumed', async () => {
  const started = await boot('silent-peer');
  const home = path.join(started.dir, 'recipient');
  let stall = 'offer';
  const peer = createServer(
    { cert: readFileSync(fixture.cert), key: readFileSync(fixture.key) },
    (request, response) => {
      if (stall === 'offer') return;
      const name = request.url.split('/').at(-1);
      if (request.method === 'POST') {
        request.resume();
        response.end('{}');
      } else if (request.url.startsWith('/v1/offers/')) {
        response.end(
          readFileSync(path.join(started.store, 'offers', `${name}.cbor`))
        );
      } else {
        const blob = readFileSync(
          path.join(started.store, 'blobs', `${name}.knolo`)
        );
        response.writeHead(200, { 'content-length': blob.length });
        response.write(blob.subarray(0, 20));
      }
    }
  );
  await new Promise((resolve) => peer.listen(0, '127.0.0.1', resolve));
  try {
    const offered = await publish(started, imageBytes('silent'), 'silent');
    const pullFromPeer = () =>
      settles(
        pullExchangeOffer(started.recipientConfig, {
          offerId: offered.offerId,
          from: `https://127.0.0.1:${peer.address().port}`,
          now: NOW,
          homeDir: home,
          idleTimeoutMs: 1000,
        })
      );

    // The peer accepts the connection and never answers.
    await assert.rejects(pullFromPeer, /peer stopped responding/);
    assert.equal(existsSync(path.join(home, 'exchange', 'claims')), false);

    // The peer goes quiet in the middle of the image.
    stall = 'blob';
    await assert.rejects(pullFromPeer, /transfer interrupted/);
    const partial = path.join(
      home,
      'exchange',
      'partial',
      `${offered.offerId}.part`
    );
    assert.equal(readFileSync(partial).length, 20);

    const pulled = await pull(started, offered, { home: 'recipient' });
    assert.deepEqual(
      readFileSync(pulled.cachePath),
      Buffer.from(offered.bytes)
    );
  } finally {
    peer.closeAllConnections();
    await new Promise((resolve) => peer.close(resolve));
    await started.close();
  }
});

test('a slow peer that keeps sending is not cut off', async () => {
  const server = createServer(
    { cert: readFileSync(fixture.cert), key: readFileSync(fixture.key) },
    (_request, response) => {
      let left = 6;
      const drip = () => {
        response.write('x');
        left -= 1;
        if (left === 0) response.end();
        else setTimeout(drip, 200);
      };
      drip();
    }
  );
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const result = await settles(
      httpsJson(`https://127.0.0.1:${server.address().port}/v1/offers/drip`, {
        method: 'GET',
        caPath: fixture.cert,
        idleTimeoutMs: 800,
      })
    );
    assert.equal(result.body.length, 6);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('an ipv6 listen host is bracketed in the endpoint url', async () => {
  const dir = path.join(fixture.root, 'ipv6');
  mkdirSync(dir, { recursive: true });
  const store = path.join(dir, 'store');
  const file = path.join(dir, 'exchange.json');
  const body = hostConfig({
    principal: 'agent-a',
    peerName: 'agent-b',
    peerUrl: 'https://127.0.0.1:9',
    store,
    senders: ['agent-b'],
    maxBytes: 10_000_000,
  });
  body.listen = '::1:0';
  writeFileSync(file, JSON.stringify(body));
  const server = await startExchangeServer(loadExchangeConfig(file), {
    homeDir: path.join(dir, 'home'),
    now: () => NOW,
  });
  try {
    assert.match(server.url, /^https:\/\/\[::1\]:\d+$/);
    const parsed = new URL(server.url);
    assert.equal(requestHostname(parsed.hostname), '::1');
    const endpoint = JSON.parse(
      readFileSync(path.join(store, 'endpoint.json'), 'utf8')
    );
    assert.equal(endpoint.url, server.url);
    await assert.rejects(
      () =>
        httpsJson(`${server.url}/v1/offers/sha256-${'ab'.repeat(32)}`, {
          method: 'GET',
          caPath: fixture.cert,
        }),
      (error) => {
        assert.notEqual(error.code, 'ENOTFOUND');
        return true;
      }
    );
  } finally {
    await server.close();
  }
});

test('a sender receipt failure stays on the response and can be retried', async () => {
  const started = await boot('receipt-fail');
  try {
    const offered = await publish(
      started,
      imageBytes('receipt-fail'),
      'receipt-fail'
    );
    const receipts = path.join(started.senderHome, 'exchange', 'receipts');
    mkdirSync(path.dirname(receipts), { recursive: true });
    writeFileSync(receipts, 'not-a-directory');
    await assert.rejects(
      () => pull(started, offered, { home: 'recipient' }),
      /not a directory|ENOTDIR|EEXIST/
    );
    assert.equal(existsSync(path.join(started.store, 'served')), false);
    rmSync(receipts);
    const pulled = await pull(started, offered, { home: 'recipient' });
    assert.equal(pulled.sha256, offered.described.sha256);
    assert.equal(
      readdirSync(path.join(started.senderHome, 'exchange', 'receipts')).some(
        (name) => name.endsWith('.cbor')
      ),
      true
    );
    assert.equal(fileCount(path.join(started.store, 'served')), 1);
    await assert.rejects(
      () => pull(started, offered, { home: 'recipient' }),
      /replay/
    );
  } finally {
    await started.close();
  }
});

test('a relay pull matches a direct pull after the sender is offline', async () => {
  const dir = path.join(fixture.root, 'relay-same');
  mkdirSync(dir, { recursive: true });
  const sender = writeAgent(dir, 'sender', 'agent-a', 'agent-b');
  const recipient = writeAgent(dir, 'recipient', 'agent-b', 'agent-a');
  const relay = await startRelay(dir, 'relay', ['agent-a-1']);
  let direct;
  try {
    const bytes = imageBytes('relay-same');
    const imagePath = path.join(dir, 'image.knolo');
    writeFileSync(imagePath, bytes);
    const described = describeKnowledgeExchangeArtifactV1(bytes);
    const published = await publishExchangeOffer(sender.config, {
      imagePath,
      to: 'agent-b',
      now: NOW,
      via: relay.url,
    });
    assert.equal(existsSync(path.join(sender.store, 'endpoint.json')), false);
    assert.equal(existsSync(path.join(sender.store, 'offers')), false);
    assert.equal(existsSync(path.join(sender.store, 'blobs')), false);

    direct = await serveCopiedOffer(
      dir,
      relay.store,
      published.offerId,
      described.sha256
    );
    const directHome = path.join(dir, 'direct-home');
    mkdirSync(directHome, { recursive: true });
    const directPull = await pullExchangeOffer(recipient.config, {
      offerId: published.offerId,
      from: direct.server.url,
      now: NOW,
      homeDir: directHome,
    });
    await direct.server.close();
    direct.server = undefined;

    const laterHome = path.join(dir, 'later-home');
    mkdirSync(laterHome, { recursive: true });
    const laterPull = await pullExchangeOffer(recipient.config, {
      offerId: published.offerId,
      from: relay.url,
      now: NOW,
      homeDir: laterHome,
    });
    const directReceipt = await inspectExchangeReceipt(
      directHome,
      directPull.receiptId,
      direct.config,
      NOW
    );
    const laterReceipt = await inspectExchangeReceipt(
      laterHome,
      laterPull.receiptId,
      direct.config,
      NOW
    );
    assert.equal(laterReceipt.offerId, directReceipt.offerId);
    assert.equal(laterReceipt.sha256, directReceipt.sha256);
    assert.equal(laterReceipt.stateRoot, directReceipt.stateRoot);
    assert.equal(laterReceipt.role, 'recipient');
    assert.equal(laterReceipt.role, directReceipt.role);
    assert.equal(laterReceipt.verification, 'verified');
    assert.equal(laterReceipt.verification, directReceipt.verification);
    assert.equal(laterReceipt.policy, 'receive');
    assert.equal(laterReceipt.policy, directReceipt.policy);
    assert.equal(laterReceipt.decision, 'accept');
    assert.equal(laterReceipt.decision, directReceipt.decision);
    assert.notEqual(laterReceipt.receiptId, directReceipt.receiptId);
    assert.equal(existsSync(path.join(relay.store, 'served')), false);
    assert.deepEqual(readFileSync(laterPull.cachePath), Buffer.from(bytes));
  } finally {
    await relay.close();
    if (direct?.server) await direct.server.close();
  }
});

test('a blob changed on the relay is refused and the cache file stays', async () => {
  const dir = path.join(fixture.root, 'relay-tamper');
  mkdirSync(dir, { recursive: true });
  const sender = writeAgent(dir, 'sender', 'agent-a', 'agent-b');
  const recipient = writeAgent(dir, 'recipient', 'agent-b', 'agent-a');
  const relay = await startRelay(dir, 'relay', ['agent-a-1']);
  try {
    const bytes = imageBytes('relay-tamper');
    const imagePath = path.join(dir, 'image.knolo');
    writeFileSync(imagePath, bytes);
    const described = describeKnowledgeExchangeArtifactV1(bytes);
    const published = await publishExchangeOffer(sender.config, {
      imagePath,
      to: 'agent-b',
      now: NOW,
      via: relay.url,
    });
    const blobFile = path.join(
      relay.store,
      'blobs',
      `${described.sha256}.knolo`
    );
    const tampered = readFileSync(blobFile);
    tampered[tampered.length - 1] ^= 0xff;
    writeFileSync(blobFile, tampered);
    const home = path.join(dir, 'home');
    const cache = contentCachePath(home, described.sha256);
    const sentinel = Buffer.from('sentinel-cache-bytes');
    mkdirSync(path.dirname(cache), { recursive: true });
    writeFileSync(cache, sentinel);
    await assert.rejects(
      () =>
        pullExchangeOffer(recipient.config, {
          offerId: published.offerId,
          from: relay.url,
          now: NOW,
          homeDir: home,
        }),
      /V5 exchange artifact digest mismatch\./
    );
    assert.deepEqual(readFileSync(cache), sentinel);
    assert.equal(
      existsSync(
        path.join(home, 'exchange', 'partial', `${published.offerId}.part`)
      ),
      false
    );
    const decisionName = readdirSync(path.join(relay.store, 'decisions'))[0];
    const decision = readFileSync(
      path.join(relay.store, 'decisions', decisionName)
    );
    const served = await httpsGet(`${relay.url}/v1/blobs/${described.sha256}`, {
      ca: readFileSync(fixture.cert),
      headers: { 'knolo-decision': decision.toString('base64url') },
    });
    assert.equal(served.status, 200);
    assert.deepEqual(served.body, tampered);
  } finally {
    await relay.close();
  }
});

test('the retention sweep drops an expired offer and an unreferenced blob', async () => {
  const dir = path.join(fixture.root, 'relay-expire');
  mkdirSync(dir, { recursive: true });
  const sender = writeAgent(dir, 'sender', 'agent-a', 'agent-b');
  let now = NOW;
  const relay = await startRelay(dir, 'relay', ['agent-a-1'], {
    retentionMs: 1_000,
    now: () => now,
  });
  try {
    const shared = imageBytes('relay-shared');
    const only = imageBytes('relay-only');
    const sharedPath = path.join(dir, 'shared.knolo');
    const onlyPath = path.join(dir, 'only.knolo');
    writeFileSync(sharedPath, shared);
    writeFileSync(onlyPath, only);
    const sharedDigest = describeKnowledgeExchangeArtifactV1(shared).sha256;
    const onlyDigest = describeKnowledgeExchangeArtifactV1(only).sha256;
    const shortOnly = await publishExchangeOffer(sender.config, {
      imagePath: onlyPath,
      to: 'agent-b',
      now: NOW,
      ttlMs: 10_000,
      via: relay.url,
    });
    const shortShared = await publishExchangeOffer(sender.config, {
      imagePath: sharedPath,
      to: 'agent-b',
      now: NOW,
      ttlMs: 10_000,
      via: relay.url,
    });
    const longShared = await publishExchangeOffer(sender.config, {
      imagePath: sharedPath,
      to: 'agent-b',
      now: NOW,
      ttlMs: 1_000_000,
      via: relay.url,
    });
    now = NOW + 10_000 + 1_000;
    await sweepRelay(relay.config, now);
    assert.equal(
      existsSync(path.join(relay.store, 'offers', `${shortOnly.offerId}.cbor`)),
      false
    );
    assert.equal(
      existsSync(path.join(relay.store, 'blobs', `${onlyDigest}.knolo`)),
      false
    );
    assert.equal(
      existsSync(
        path.join(relay.store, 'offers', `${shortShared.offerId}.cbor`)
      ),
      false
    );
    assert.equal(
      existsSync(
        path.join(relay.store, 'offers', `${longShared.offerId}.cbor`)
      ),
      true
    );
    assert.equal(
      existsSync(path.join(relay.store, 'blobs', `${sharedDigest}.knolo`)),
      true
    );
    now = NOW + 1_000_000 + 1_000;
    await sweepRelay(relay.config, now);
    assert.equal(
      existsSync(
        path.join(relay.store, 'offers', `${longShared.offerId}.cbor`)
      ),
      false
    );
    assert.equal(
      existsSync(path.join(relay.store, 'blobs', `${sharedDigest}.knolo`)),
      false
    );
    const gone = await httpsJson(
      `${relay.url}/v1/offers/${shortOnly.offerId}`,
      { method: 'GET', caPath: fixture.cert }
    );
    assert.equal(gone.status, 404);
  } finally {
    await relay.close();
  }
});

test('a relay refuses decisions and blob downloads for expired offers and decisions during retention', async () => {
  const dir = path.join(fixture.root, 'relay-expired-refusal');
  mkdirSync(dir, { recursive: true });
  const sender = writeAgent(dir, 'sender', 'agent-a', 'agent-b');
  const recipient = writeAgent(dir, 'recipient', 'agent-b', 'agent-a');
  let now = NOW;
  const relay = await startRelay(dir, 'relay', ['agent-a-1'], {
    retentionMs: 60_000,
    now: () => now,
  });
  try {
    const bytes = imageBytes('relay-expired-refusal');
    const imagePath = path.join(dir, 'image.knolo');
    writeFileSync(imagePath, bytes);
    const described = describeKnowledgeExchangeArtifactV1(bytes);
    const published = await publishExchangeOffer(sender.config, {
      imagePath,
      to: 'agent-b',
      now: NOW,
      ttlMs: 20_000,
      via: relay.url,
    });
    const home = path.join(dir, 'home');
    mkdirSync(home, { recursive: true });
    await pullExchangeOffer(recipient.config, {
      offerId: published.offerId,
      from: relay.url,
      now: NOW,
      ttlMs: 5_000,
      homeDir: home,
    });
    const decisionName = readdirSync(path.join(relay.store, 'decisions'))[0];
    const shortDecisionBytes = readFileSync(
      path.join(relay.store, 'decisions', decisionName)
    );

    // 1. Expired decision while the offer itself is still valid.
    now = NOW + 5_000;
    const postExpiredDecision = await httpsJson(
      `${relay.url}/v1/offers/${published.offerId}/decision`,
      {
        method: 'POST',
        body: shortDecisionBytes,
        headers: { 'content-type': 'application/cbor' },
        caPath: fixture.cert,
      }
    );
    assert.equal(postExpiredDecision.status, 410);
    assert.equal(
      JSON.parse(Buffer.from(postExpiredDecision.body).toString('utf8')).code,
      'expired'
    );

    const getBlobExpiredDecision = await httpsGet(
      `${relay.url}/v1/blobs/${described.sha256}`,
      {
        ca: readFileSync(fixture.cert),
        headers: {
          'knolo-decision': shortDecisionBytes.toString('base64url'),
        },
      }
    );
    assert.equal(getBlobExpiredDecision.status, 410);
    assert.equal(
      JSON.parse(getBlobExpiredDecision.body.toString('utf8')).code,
      'expired'
    );

    // 2. Expired offer (still within retentionMs) even with a longer-lived decision.
    const storedOffer = decodeKnowledgeExchangeOfferV1(
      new Uint8Array(
        readFileSync(
          path.join(relay.store, 'offers', `${published.offerId}.cbor`)
        )
      )
    );
    const recipientIdentity = await loadExchangeIdentity(recipient.config);
    const longDecision = await signKnowledgeExchangeDecisionWithEd25519(
      createKnowledgeExchangeDecisionV1({
        offer: storedOffer,
        decision: 'accept',
        algorithm: 'Ed25519',
        keyId: recipient.config.identity.keyId,
        keyringRoot: KEYRING_ROOT,
        nonce: new Uint8Array(16).fill(7),
        issuedAt: NOW,
        expiresAt: NOW + 40_000,
      }),
      recipientIdentity.privateKey,
      globalThis.crypto
    );
    const longDecisionBytes = Buffer.from(
      encodeKnowledgeExchangeDecisionV1(longDecision)
    );
    now = NOW + 20_000;
    const postExpiredOffer = await httpsJson(
      `${relay.url}/v1/offers/${published.offerId}/decision`,
      {
        method: 'POST',
        body: longDecisionBytes,
        headers: { 'content-type': 'application/cbor' },
        caPath: fixture.cert,
      }
    );
    assert.equal(postExpiredOffer.status, 410);
    assert.equal(
      JSON.parse(Buffer.from(postExpiredOffer.body).toString('utf8')).code,
      'expired'
    );

    const getBlobExpiredOffer = await httpsGet(
      `${relay.url}/v1/blobs/${described.sha256}`,
      {
        ca: readFileSync(fixture.cert),
        headers: {
          'knolo-decision': longDecisionBytes.toString('base64url'),
        },
      }
    );
    assert.equal(getBlobExpiredOffer.status, 410);
    assert.equal(
      JSON.parse(getBlobExpiredOffer.body.toString('utf8')).code,
      'expired'
    );
  } finally {
    await relay.close();
  }
});

test('a relay sweeps unreferenced blobs using the injected clock', async () => {
  const dir = path.join(fixture.root, 'relay-injected-clock');
  mkdirSync(dir, { recursive: true });
  // Start ahead of wall-clock mtime so retentionMs alone would sweep the blob
  // immediately unless storeBlob() and sweepRelay() both use the injected clock.
  const base = Date.now() + 60_000;
  let now = base;
  const relay = await startRelay(dir, 'relay', ['agent-a-1'], {
    retentionMs: 1_000,
    now: () => now,
  });
  try {
    const bytes = imageBytes('relay-orphan-clock');
    const described = describeKnowledgeExchangeArtifactV1(bytes);
    const put = await httpsJson(`${relay.url}/v1/blobs/${described.sha256}`, {
      method: 'PUT',
      body: bytes,
      headers: { 'content-type': 'application/octet-stream' },
      caPath: fixture.cert,
    });
    assert.equal(put.status, 201);
    const blobFile = path.join(
      relay.store,
      'blobs',
      `${described.sha256}.knolo`
    );
    assert.equal(existsSync(blobFile), true);

    // Inside UPLOAD_GRACE_MS (30s) on the injected clock: blob must survive.
    now = base + 10_000;
    await httpsJson(`${relay.url}/v1/offers/${'sha256-' + '00'.repeat(32)}`, {
      method: 'GET',
      caPath: fixture.cert,
    });
    assert.equal(existsSync(blobFile), true);

    // Past UPLOAD_GRACE_MS (30s) on the injected clock: blob must be swept.
    now = base + 35_000;
    await httpsJson(`${relay.url}/v1/offers/${'sha256-' + '00'.repeat(32)}`, {
      method: 'GET',
      caPath: fixture.cert,
    });
    assert.equal(existsSync(blobFile), false);
  } finally {
    await relay.close();
  }
});

test('a sender key outside the relay allow-list cannot upload', async () => {
  const dir = path.join(fixture.root, 'relay-deny');
  mkdirSync(dir, { recursive: true });
  const outsider = writeAgent(dir, 'outsider', 'agent-c', 'agent-b');
  const relay = await startRelay(dir, 'relay', ['agent-a-1']);
  try {
    const imagePath = path.join(dir, 'image.knolo');
    writeFileSync(imagePath, imageBytes('relay-deny'));
    await assert.rejects(
      () =>
        publishExchangeOffer(outsider.config, {
          imagePath,
          to: 'agent-b',
          now: NOW,
          via: relay.url,
        }),
      /V5 exchange relay sender is not allowed\./
    );
    assert.equal(existsSync(path.join(relay.store, 'offers')), false);
  } finally {
    await relay.close();
  }
});

async function createFixture() {
  const root = mkdtempSync(path.join(tmpdir(), 'knolo-exchange-'));
  const cert = path.join(root, 'tls.crt');
  const key = path.join(root, 'tls.key');
  writeFileSync(
    path.join(root, 'san.cnf'),
    [
      '[req]',
      'distinguished_name = req_distinguished_name',
      'x509_extensions = v3_req',
      'prompt = no',
      '[req_distinguished_name]',
      'CN = localhost',
      '[v3_req]',
      'subjectAltName = DNS:localhost,IP:127.0.0.1',
      'basicConstraints = CA:FALSE',
      'keyUsage = digitalSignature,keyEncipherment',
      'extendedKeyUsage = serverAuth',
      '',
    ].join('\n')
  );
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-sha256',
      '-days',
      '2',
      '-nodes',
      '-keyout',
      'tls.key',
      '-out',
      'tls.crt',
      '-config',
      'san.cnf',
      '-extensions',
      'v3_req',
    ],
    { cwd: root, stdio: 'pipe' }
  );
  const agents = ['agent-a', 'agent-b', 'agent-c'];
  const keys = {};
  const pems = {};
  for (const principal of agents) {
    const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, [
      'sign',
      'verify',
    ]);
    const raw = Buffer.from(
      await crypto.subtle.exportKey('raw', pair.publicKey)
    );
    const pkcs8 = Buffer.from(
      await crypto.subtle.exportKey('pkcs8', pair.privateKey)
    );
    const pem = path.join(root, `${principal}.pem`);
    writeFileSync(
      pem,
      `-----BEGIN PRIVATE KEY-----\n${pkcs8.toString('base64')}\n-----END PRIVATE KEY-----\n`
    );
    keys[principal] = raw.toString('base64');
    pems[principal] = pem;
  }
  const keyring = path.join(root, 'keyring.json');
  writeFileSync(
    keyring,
    JSON.stringify({
      keyringRoot: KEYRING_ROOT,
      keys: agents.map((principal) => ({
        principal,
        keyId: `${principal}-1`,
        publicKey: keys[principal],
      })),
    })
  );
  return { root, cert, key, pems, keyring };
}

function configDocument(dir, overrides) {
  return {
    identity: {
      principal: 'agent-a',
      keyId: 'agent-a-1',
      privateKeyPath: path.join(dir, 'missing.pem'),
      keyringPath: path.join(dir, 'missing-keyring.json'),
    },
    listen: '127.0.0.1:0',
    tls: {
      cert: path.join(dir, 'tls.crt'),
      key: path.join(dir, 'tls.key'),
      ca: path.join(dir, 'tls.crt'),
    },
    store: path.join(dir, 'store'),
    peers: {
      'agent-b': {
        principal: 'agent-b',
        keyId: 'agent-b-1',
        url: 'https://127.0.0.1:9',
      },
    },
    policy: {
      receive: {
        senders: ['agent-b'],
        kinds: ['knowledge-image'],
        maxBytes: 1_000_000,
        namespaces: [],
      },
      adopt: 'deny',
    },
    ...overrides,
  };
}

function writeJson(file, value) {
  writeFileSync(file, JSON.stringify(value));
  return file;
}

function hostConfig({
  principal,
  peerName,
  peerUrl,
  store,
  senders,
  maxBytes,
  adopt = 'deny',
}) {
  return {
    identity: {
      principal,
      keyId: `${principal}-1`,
      privateKeyPath: fixture.pems[principal],
      keyringPath: fixture.keyring,
    },
    listen: '127.0.0.1:0',
    tls: { cert: fixture.cert, key: fixture.key, ca: fixture.cert },
    store,
    peers: {
      [peerName]: { principal: peerName, keyId: `${peerName}-1`, url: peerUrl },
    },
    policy: {
      receive: {
        senders,
        kinds: ['knowledge-image'],
        maxBytes,
        namespaces: [],
      },
      adopt,
    },
  };
}

async function boot(name, options = {}) {
  const dir = path.join(fixture.root, name);
  mkdirSync(dir, { recursive: true });
  const store = path.join(dir, 'store');
  const senderHome = path.join(dir, 'home-sender');
  const senderFile = path.join(dir, 'sender.json');
  const senderBody = hostConfig({
    principal: 'agent-a',
    peerName: 'agent-b',
    peerUrl: 'https://127.0.0.1:9',
    store,
    senders: ['agent-b'],
    maxBytes: 10_000_000,
  });
  writeFileSync(senderFile, JSON.stringify(senderBody));
  const senderConfig = loadExchangeConfig(senderFile);
  let server = await startExchangeServer(senderConfig, {
    homeDir: senderHome,
    now: () => NOW,
    ...(options.truncateAfter === undefined
      ? {}
      : { truncateAfter: options.truncateAfter }),
  });
  const recipientFile = path.join(dir, 'recipient.json');
  const recipientBody = hostConfig({
    principal: 'agent-b',
    peerName: 'agent-a',
    peerUrl: server.url,
    store: path.join(dir, 'recipient-store'),
    senders: ['agent-a'],
    maxBytes: 10_000_000,
  });
  writeFileSync(recipientFile, JSON.stringify(recipientBody));
  const recipientConfig = loadExchangeConfig(recipientFile);
  return {
    dir,
    store,
    senderHome,
    senderConfig,
    recipientConfig,
    server,
    async close() {
      if (this.server) {
        const current = this.server;
        this.server = undefined;
        await current.close();
      }
    },
  };
}

function imageBytes(text) {
  return createKnowledgeImageV5({
    objects: [
      { kind: 'metadata', bytes: new TextEncoder().encode(text), meta: {} },
    ],
  }).bytes;
}

async function publish(started, bytes, label) {
  const imagePath = path.join(started.dir, `${label}.knolo`);
  writeFileSync(imagePath, bytes);
  const published = await publishExchangeOffer(started.senderConfig, {
    imagePath,
    to: 'agent-b',
    now: NOW,
  });
  return {
    ...published,
    described: describeKnowledgeExchangeArtifactV1(bytes),
    bytes,
  };
}

async function pull(started, offered, options) {
  const home = path.join(started.dir, options.home);
  mkdirSync(home, { recursive: true });
  const config = options.config ?? (await recipientFor(started, options));
  return pullExchangeOffer(config, {
    offerId: offered.offerId,
    from: 'agent-a',
    now: options.now ?? NOW,
    homeDir: home,
  });
}

async function recipientFor(started, options) {
  if (
    !options.senders &&
    !options.maxBytes &&
    !options.principal &&
    !options.revokeSender
  )
    return started.recipientConfig;
  const principal = options.principal ?? 'agent-b';
  const file = path.join(started.dir, `${options.home}.json`);
  let keyringPath = fixture.keyring;
  if (options.revokeSender) {
    keyringPath = path.join(started.dir, 'keyring-revoked.json');
    const keyring = JSON.parse(readFileSync(fixture.keyring, 'utf8'));
    for (const key of keyring.keys) {
      if (key.principal === 'agent-a') key.revokedAt = NOW;
    }
    writeFileSync(keyringPath, JSON.stringify(keyring));
  }
  const body = hostConfig({
    principal,
    peerName: 'agent-a',
    peerUrl: started.server.url,
    store: path.join(started.dir, `${options.home}-store`),
    senders: options.senders ?? ['agent-a'],
    maxBytes: options.maxBytes ?? 10_000_000,
  });
  body.identity.keyringPath = keyringPath;
  writeFileSync(file, JSON.stringify(body));
  return loadExchangeConfig(file);
}

// Rejects instead of hanging the suite when a request never settles.
async function settles(promise) {
  let timer;
  const hung = new Promise((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('Request never settled.')), 5000);
  });
  try {
    return await Promise.race([promise, hung]);
  } finally {
    clearTimeout(timer);
  }
}

function decisionCount(started) {
  return fileCount(path.join(started.store, 'decisions'));
}

function fileCount(dir) {
  if (!existsSync(dir)) return 0;
  return readdirSync(dir).length;
}

function filesUnder(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...filesUnder(full));
    else out.push(full);
  }
  return out;
}

function httpsGet(url, { ca, headers }) {
  const target = new URL(url);
  return new Promise((resolve, reject) => {
    const req = httpsRequest(
      {
        protocol: target.protocol,
        hostname: target.hostname,
        port: target.port,
        path: target.pathname,
        method: 'GET',
        headers,
        ca,
        ...(isIP(target.hostname) ? {} : { servername: target.hostname }),
        agent: false,
      },
      (response) => {
        const chunks = [];
        response.on('data', (chunk) => chunks.push(chunk));
        response.on('end', () =>
          resolve({
            status: response.statusCode,
            headers: response.headers,
            body: Buffer.concat(chunks),
          })
        );
      }
    );
    req.on('error', reject);
    req.end();
  });
}

function writeAgent(dir, name, principal, peerName) {
  const store = path.join(dir, `${name}-store`);
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${name}.json`);
  writeFileSync(
    file,
    JSON.stringify(
      hostConfig({
        principal,
        peerName,
        peerUrl: 'https://127.0.0.1:9',
        store,
        senders: [peerName],
        maxBytes: 10_000_000,
      })
    )
  );
  return { file, config: loadExchangeConfig(file), store };
}

async function startRelay(dir, name, senders, options = {}) {
  const store = path.join(dir, `${name}-store`);
  mkdirSync(store, { recursive: true });
  const file = path.join(dir, `${name}.json`);
  writeFileSync(
    file,
    JSON.stringify({
      listen: '127.0.0.1:0',
      tls: { cert: fixture.cert, key: fixture.key },
      store,
      maxBytes: options.maxBytes ?? 10_000_000,
      retentionMs: options.retentionMs ?? 60_000,
      senders,
    })
  );
  const config = loadRelayConfig(file);
  const server = await startExchangeRelay(config, {
    now: options.now ?? (() => NOW),
  });
  return {
    config,
    store,
    url: server.url,
    close: () => server.close(),
  };
}

async function serveCopiedOffer(dir, relayStore, offerId, sha256) {
  const store = path.join(dir, 'direct-store');
  mkdirSync(path.join(store, 'offers'), { recursive: true });
  mkdirSync(path.join(store, 'blobs'), { recursive: true });
  cpSync(
    path.join(relayStore, 'offers', `${offerId}.cbor`),
    path.join(store, 'offers', `${offerId}.cbor`)
  );
  cpSync(
    path.join(relayStore, 'blobs', `${sha256}.knolo`),
    path.join(store, 'blobs', `${sha256}.knolo`)
  );
  const file = path.join(dir, 'direct.json');
  writeFileSync(
    file,
    JSON.stringify(
      hostConfig({
        principal: 'agent-a',
        peerName: 'agent-b',
        peerUrl: 'https://127.0.0.1:9',
        store,
        senders: ['agent-b'],
        maxBytes: 10_000_000,
      })
    )
  );
  const config = loadExchangeConfig(file);
  const server = await startExchangeServer(config, {
    homeDir: path.join(dir, 'direct-sender-home'),
    now: () => NOW,
  });
  return { server, config, store };
}

async function waitForFiles(dir, suffix, count) {
  const started = Date.now();
  while (Date.now() - started < 3000) {
    if (existsSync(dir)) {
      const found = readdirSync(dir).filter((name) => name.endsWith(suffix));
      if (found.length >= count) return found;
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`Timed out waiting for ${suffix} files in ${dir}.`);
}

test('inspect and adopt verify receipt signatures, ids, policy, and reject malformed keyring timestamps', async () => {
  const dir = path.join(fixture.root, 'receipt-security');
  mkdirSync(dir, { recursive: true });
  const image = imageBytes('receipt-security-check');
  const imagePath = path.join(dir, 'source.knolo');
  writeFileSync(imagePath, image);

  const senderFile = path.join(dir, 'sender.json');
  const recipientFile = path.join(dir, 'recipient.json');
  writeFileSync(
    senderFile,
    JSON.stringify(
      hostConfig({
        principal: 'agent-a',
        peerName: 'agent-b',
        peerUrl: 'https://127.0.0.1:9',
        store: path.join(dir, 'sender-store'),
        senders: ['agent-b'],
        maxBytes: 10_000_000,
      })
    )
  );
  writeFileSync(
    recipientFile,
    JSON.stringify(
      hostConfig({
        principal: 'agent-b',
        peerName: 'agent-a',
        peerUrl: 'https://127.0.0.1:9',
        store: path.join(dir, 'recipient-store'),
        senders: ['agent-a'],
        maxBytes: 10_000_000,
        adopt: 'allow',
      })
    )
  );
  const senderConfig = loadExchangeConfig(senderFile);
  const recipientConfig = loadExchangeConfig(recipientFile);

  const exported = await exportExchangeDirectory(senderConfig, {
    imagePath,
    to: 'agent-b',
    outDir: path.join(dir, 'handoff'),
    now: NOW,
  });
  const home = path.join(dir, 'recipient-home');
  const imported = await importExchangeDirectory(recipientConfig, {
    directory: exported.directory,
    now: NOW,
    homeDir: home,
  });

  // 1. Valid recipient receipt verifies even when recipient storePath has no local offer file.
  const verified = await inspectExchangeReceipt(
    home,
    imported.receiptId,
    recipientConfig,
    NOW
  );
  assert.equal(verified.receiptId, imported.receiptId);

  // 2. Swapping receipt file under another receiptId fails closed.
  const receiptsDir = path.join(home, 'exchange', 'receipts');
  const origFile = path.join(receiptsDir, `${imported.receiptId}.cbor`);
  const origBytes = readFileSync(origFile);
  const swappedId = `sha256-${'f'.repeat(64)}`;
  writeFileSync(path.join(receiptsDir, `${swappedId}.cbor`), origBytes);
  await assert.rejects(
    () => inspectExchangeReceipt(home, swappedId, recipientConfig, NOW),
    /receipt id mismatch/
  );
  await assert.rejects(
    () =>
      adoptExchangeReceipt(recipientConfig, {
        receiptId: swappedId,
        storePath: path.join(dir, 'swapped.knolo'),
        homeDir: home,
        now: NOW,
      }),
    /receipt id mismatch/
  );

  // 3. Forged / tampered signature fails closed in both inspectExchangeReceipt and adoptExchangeReceipt.
  const decoded = decodeKnowledgeExchangeReceiptV1(new Uint8Array(origBytes));
  const forged = {
    ...decoded,
    signature: new Uint8Array(64),
  };
  const forgedHome = path.join(dir, 'forged-home');
  cpSync(home, forgedHome, { recursive: true });
  writeFileSync(
    path.join(forgedHome, 'exchange', 'receipts', `${imported.receiptId}.cbor`),
    encodeKnowledgeExchangeReceiptV1(forged)
  );
  await assert.rejects(
    () =>
      inspectExchangeReceipt(
        forgedHome,
        imported.receiptId,
        recipientConfig,
        NOW
      ),
    /signature verification failed/
  );
  const forgedStore = path.join(dir, 'forged-store.knolo');
  await assert.rejects(
    () =>
      adoptExchangeReceipt(recipientConfig, {
        receiptId: imported.receiptId,
        storePath: forgedStore,
        homeDir: forgedHome,
        now: NOW,
      }),
    /signature verification failed/
  );
  assert.equal(existsSync(forgedStore), false);

  // 4. Expired receipt fails closed during adoptExchangeReceipt.
  const expiredStore = path.join(dir, 'expired-store.knolo');
  await assert.rejects(
    () =>
      adoptExchangeReceipt(recipientConfig, {
        receiptId: imported.receiptId,
        storePath: expiredStore,
        homeDir: home,
        now: decoded.expiresAt + 1,
      }),
    /outside its validity window/
  );
  assert.equal(existsSync(expiredStore), false);

  // 5. Malformed non-numeric revokedAt / notAfter in keyring.json must fail closed, never drop revocation.
  const badKeyringPath = path.join(dir, 'bad-keyring.json');
  const badKeyring = JSON.parse(readFileSync(fixture.keyring, 'utf8'));
  badKeyring.keys[0].revokedAt = '2026-01-01T00:00:00Z';
  writeFileSync(badKeyringPath, JSON.stringify(badKeyring));
  const badConfigFile = path.join(dir, 'bad-recipient.json');
  const rawRecipient = JSON.parse(readFileSync(recipientFile, 'utf8'));
  rawRecipient.identity.keyringPath = badKeyringPath;
  writeFileSync(badConfigFile, JSON.stringify(rawRecipient));
  await assert.rejects(
    () =>
      inspectExchangeReceipt(
        home,
        imported.receiptId,
        loadExchangeConfig(badConfigFile),
        NOW
      ),
    /revokedAt is malformed/
  );
});

test('peerByName ignores Object.prototype, parsePeers validates HTTPS URLs, config tolerates BOM, and receive policy rejects invalid sizes', () => {
  const dir = path.join(fixture.root, 'config-policy-hardening');
  mkdirSync(dir, { recursive: true });
  const baseCfg = configDocument(dir, {
    policy: {
      receive: {
        senders: ['alice'],
        kinds: ['knowledge-image'],
        maxBytes: 1024,
        namespaces: ['contracts'],
      },
      adopt: 'deny',
    },
  });

  // 1. UTF-8 BOM config loads cleanly and peerByName ignores inherited Object.prototype keys.
  const bomFile = path.join(dir, 'bom-config.json');
  writeFileSync(bomFile, `\uFEFF${JSON.stringify(baseCfg)}`, 'utf8');
  const loaded = loadExchangeConfig(bomFile);
  assert.throws(() => peerByName(loaded, 'toString'), /was not configured/);
  assert.throws(() => peerByName(loaded, 'constructor'), /was not configured/);
  assert.throws(() => peerByName(loaded, '__proto__'), /was not configured/);

  // 2. Malformed https:// peer URLs and blank namespace entries fail closed.
  const badUrlFile = path.join(dir, 'bad-url.json');
  writeFileSync(
    badUrlFile,
    JSON.stringify({
      ...baseCfg,
      peers: {
        alice: { principal: 'alice', keyId: 'k1', url: 'https://' },
      },
    })
  );
  assert.throws(() => loadExchangeConfig(badUrlFile), /url must be https/);

  const badNsFile = path.join(dir, 'bad-ns.json');
  writeFileSync(
    badNsFile,
    JSON.stringify({
      ...baseCfg,
      policy: {
        ...baseCfg.policy,
        receive: { ...baseCfg.policy.receive, namespaces: ['   '] },
      },
    })
  );
  assert.throws(() => loadExchangeConfig(badNsFile), /namespaces/i);

  // 3. Receive policy fails closed on NaN, negative, float, Infinity sizeBytes or invalid maxBytes.
  const validOffer = {
    sender: 'alice',
    artifactKind: 'knowledge-image',
    sizeBytes: 64,
    namespace: 'contracts',
  };
  assert.equal(
    evaluateReceivePolicy(loaded.policy.receive, validOffer).ok,
    true
  );
  for (const badSize of [Number.NaN, -1, 1.5, Number.POSITIVE_INFINITY]) {
    assert.equal(
      evaluateReceivePolicy(loaded.policy.receive, {
        ...validOffer,
        sizeBytes: badSize,
      }).ok,
      false
    );
  }
  for (const badMax of [Number.NaN, 0, -10, Number.POSITIVE_INFINITY]) {
    assert.equal(
      evaluateReceivePolicy(
        { ...loaded.policy.receive, maxBytes: badMax },
        validOffer
      ).ok,
      false
    );
  }
});
