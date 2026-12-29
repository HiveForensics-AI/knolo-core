import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import {
  exportExchangeDirectory,
  importExchangeDirectory,
  inspectExchangeReceipt,
} from '../dist/index.js';

const NOW = 1_700_000_000_000;

function makeEd25519Identity(root, principal, keyId) {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const rawPublic = publicKey
    .export({ type: 'spki', format: 'der' })
    .subarray(-32);
  const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const privateKeyPath = path.join(root, `${principal}.key.pem`);
  writeFileSync(privateKeyPath, privatePem, 'utf8');
  return {
    principal,
    keyId,
    privateKeyPath,
    keyringEntry: {
      principal,
      keyId,
      publicKey: Buffer.from(rawPublic).toString('base64'),
    },
  };
}

function makeFixture() {
  const root = mkdtempSync(path.join(tmpdir(), 'knolo-exchange-fs-exotic-'));
  const sender = makeEd25519Identity(root, 'agent-a', 'agent-a-1');
  const recipient = makeEd25519Identity(root, 'agent-b', 'agent-b-1');
  const keyringPath = path.join(root, 'keyring.json');
  writeFileSync(
    keyringPath,
    JSON.stringify({ keys: [sender.keyringEntry, recipient.keyringEntry] }),
    'utf8'
  );
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('filesystem-exotic-snapshot-fixture'),
        meta: {},
      },
    ],
  });
  const imagePath = path.join(root, 'sample.knolo');
  writeFileSync(imagePath, image.bytes);

  const senderConfig = {
    identity: {
      principal: sender.principal,
      keyId: sender.keyId,
      privateKeyPath: sender.privateKeyPath,
      keyringPath,
    },
    listen: { host: '127.0.0.1', port: 0 },
    tls: { certPath: '', keyPath: '', caPath: '' },
    peers: {
      'agent-b': {
        principal: recipient.principal,
        url: 'https://127.0.0.1:9443',
      },
    },
    policy: {
      receive: {
        senders: [recipient.principal],
        kinds: ['knowledge-image'],
        maxBytes: 1_000_000,
        namespaces: [],
      },
      adopt: 'deny',
    },
  };
  const recipientConfig = {
    identity: {
      principal: recipient.principal,
      keyId: recipient.keyId,
      privateKeyPath: recipient.privateKeyPath,
      keyringPath,
    },
    listen: { host: '127.0.0.1', port: 0 },
    tls: { certPath: '', keyPath: '', caPath: '' },
    peers: {
      'agent-a': {
        principal: sender.principal,
        url: 'https://127.0.0.1:9444',
      },
    },
    policy: {
      receive: {
        senders: [sender.principal],
        kinds: ['knowledge-image'],
        maxBytes: 1_000_000,
        namespaces: [],
      },
      adopt: 'deny',
    },
  };
  return { root, imagePath, senderConfig, recipientConfig, keyringPath };
}

function makeExoticValues() {
  const reparentedDate = Object.setPrototypeOf(new Date(), Object.prototype);
  const reparentedMap = Object.setPrototypeOf(new Map(), Object.prototype);
  const reparentedSet = Object.setPrototypeOf(new Set(), Object.prototype);
  const reparentedRegExp = Object.setPrototypeOf(/abc/g, Object.prototype);
  const reparentedBuffer = Object.setPrototypeOf(
    new ArrayBuffer(4),
    Object.prototype
  );
  const reparentedView = Object.setPrototypeOf(
    new Uint8Array(4),
    Object.prototype
  );
  const strippedError = Object.setPrototypeOf(new Error('boom'), null);
  const reparentedError = Object.setPrototypeOf(
    new Error('boom'),
    Object.prototype
  );
  const taggedErrorOwn = Object.defineProperty(
    new Error('boom'),
    Symbol.toStringTag,
    { value: 'Object' }
  );
  const taggedErrorProto = Object.setPrototypeOf(new Error('boom'), {
    [Symbol.toStringTag]: 'Object',
  });
  const taggedPlain = Object.defineProperty({}, Symbol.toStringTag, {
    value: 'Custom',
  });
  const boxedNumber = Object.setPrototypeOf(new Number(1), Object.prototype);
  const boxedBoolean = Object.setPrototypeOf(
    new Boolean(true),
    Object.prototype
  );
  const boxedString = Object.setPrototypeOf(new String('x'), Object.prototype);

  return [
    null,
    'str',
    42,
    [],
    new Date(),
    reparentedDate,
    new Map(),
    reparentedMap,
    new Set(),
    reparentedSet,
    /abc/g,
    reparentedRegExp,
    new ArrayBuffer(4),
    reparentedBuffer,
    new Uint8Array(4),
    reparentedView,
    new DataView(new ArrayBuffer(4)),
    new WeakMap(),
    new WeakSet(),
    Promise.resolve(),
    new Error('boom'),
    strippedError,
    reparentedError,
    taggedErrorOwn,
    taggedErrorProto,
    taggedPlain,
    boxedNumber,
    boxedBoolean,
    boxedString,
  ];
}

test('exportExchangeDirectory and importExchangeDirectory reject exotic built-ins and prototype-stripped Errors', async (t) => {
  const fx = makeFixture();
  t.after(() => rmSync(fx.root, { recursive: true, force: true }));
  const outDir = path.join(fx.root, 'out');
  const homeDir = path.join(fx.root, 'home');

  for (const exotic of makeExoticValues()) {
    await assert.rejects(
      () =>
        exportExchangeDirectory(exotic, {
          imagePath: fx.imagePath,
          to: 'agent-b',
          outDir,
          now: NOW,
        }),
      /config must be an object/
    );
    await assert.rejects(
      () => exportExchangeDirectory(fx.senderConfig, exotic),
      /export input must be an object/
    );
    await assert.rejects(
      () =>
        exportExchangeDirectory(
          { ...fx.senderConfig, identity: exotic },
          {
            imagePath: fx.imagePath,
            to: 'agent-b',
            outDir,
            now: NOW,
          }
        ),
      /identity config is malformed/
    );
    await assert.rejects(
      () =>
        exportExchangeDirectory(
          { ...fx.senderConfig, peers: exotic },
          {
            imagePath: fx.imagePath,
            to: 'agent-b',
            outDir,
            now: NOW,
          }
        ),
      /peers config is malformed/
    );
    await assert.rejects(
      () =>
        exportExchangeDirectory(
          { ...fx.senderConfig, peers: { 'agent-b': exotic } },
          {
            imagePath: fx.imagePath,
            to: 'agent-b',
            outDir,
            now: NOW,
          }
        ),
      /peer agent-b is malformed/
    );

    await assert.rejects(
      () =>
        importExchangeDirectory(exotic, {
          directory: outDir,
          now: NOW,
          homeDir,
        }),
      /config must be an object/
    );
    await assert.rejects(
      () => importExchangeDirectory(fx.recipientConfig, exotic),
      /import input must be an object/
    );
    await assert.rejects(
      () =>
        importExchangeDirectory(
          { ...fx.recipientConfig, identity: exotic },
          { directory: outDir, now: NOW, homeDir }
        ),
      /identity config is malformed/
    );
    await assert.rejects(
      () =>
        importExchangeDirectory(
          { ...fx.recipientConfig, policy: exotic },
          { directory: outDir, now: NOW, homeDir }
        ),
      /policy config is malformed/
    );
    await assert.rejects(
      () =>
        importExchangeDirectory(
          {
            ...fx.recipientConfig,
            policy: { receive: exotic, adopt: 'deny' },
          },
          { directory: outDir, now: NOW, homeDir }
        ),
      /receive policy is malformed/
    );
  }
});

test('exportExchangeDirectory and importExchangeDirectory ignore inherited prototype properties on config and input', async (t) => {
  const fx = makeFixture();
  t.after(() => rmSync(fx.root, { recursive: true, force: true }));
  const outDir = path.join(fx.root, 'out');
  const homeDir = path.join(fx.root, 'home');

  await assert.rejects(
    () =>
      exportExchangeDirectory(
        fx.senderConfig,
        Object.create({
          imagePath: fx.imagePath,
          to: 'agent-b',
          outDir,
          now: NOW,
        })
      ),
    /non-negative safe integer/
  );
  await assert.rejects(
    () =>
      exportExchangeDirectory(Object.create(fx.senderConfig), {
        imagePath: fx.imagePath,
        to: 'agent-b',
        outDir,
        now: NOW,
      }),
    /identity config is malformed/
  );
  await assert.rejects(
    () =>
      exportExchangeDirectory(
        {
          ...fx.senderConfig,
          peers: Object.create(fx.senderConfig.peers),
        },
        {
          imagePath: fx.imagePath,
          to: 'agent-b',
          outDir,
          now: NOW,
        }
      ),
    /peer was not configured/
  );
  await assert.rejects(
    () =>
      exportExchangeDirectory(
        {
          ...fx.senderConfig,
          peers: {
            'agent-b': Object.create(fx.senderConfig.peers['agent-b']),
          },
        },
        {
          imagePath: fx.imagePath,
          to: 'agent-b',
          outDir,
          now: NOW,
        }
      ),
    /peer agent-b principal must be a non-empty string/
  );

  const handoffDir = path.join(fx.root, 'handoff-inherited');
  await exportExchangeDirectory(fx.senderConfig, {
    imagePath: fx.imagePath,
    to: 'agent-b',
    outDir: handoffDir,
    now: NOW,
  });

  await assert.rejects(
    () =>
      importExchangeDirectory(
        fx.recipientConfig,
        Object.create({ directory: handoffDir, now: NOW, homeDir })
      ),
    /non-negative safe integer/
  );
  await assert.rejects(
    () =>
      importExchangeDirectory(Object.create(fx.recipientConfig), {
        directory: handoffDir,
        now: NOW,
        homeDir,
      }),
    /identity config is malformed/
  );
  await assert.rejects(
    () =>
      importExchangeDirectory(
        {
          ...fx.recipientConfig,
          policy: Object.create(fx.recipientConfig.policy),
        },
        { directory: handoffDir, now: NOW, homeDir }
      ),
    /receive policy is malformed/
  );
  await assert.rejects(
    () =>
      importExchangeDirectory(
        {
          ...fx.recipientConfig,
          policy: {
            receive: Object.create(fx.recipientConfig.policy.receive),
            adopt: 'deny',
          },
        },
        { directory: handoffDir, now: NOW, homeDir }
      ),
    /policy denied/
  );
  assert.equal(existsSync(path.join(homeDir, 'cache')), false);
});

test('exportExchangeDirectory and importExchangeDirectory snapshot config and input getters in a single pass', async (t) => {
  const fx = makeFixture();
  t.after(() => rmSync(fx.root, { recursive: true, force: true }));
  const handoffDir = path.join(fx.root, 'handoff');
  const homeDir = path.join(fx.root, 'home');

  const exportReads = {
    identity: 0,
    principal: 0,
    keyId: 0,
    privateKeyPath: 0,
    keyringPath: 0,
    peers: 0,
    peerEntry: 0,
    peerPrincipal: 0,
    imagePath: 0,
    to: 0,
    outDir: 0,
    now: 0,
    ttlMs: 0,
    namespace: 0,
  };

  const getterSenderConfig = {
    get identity() {
      exportReads.identity += 1;
      if (exportReads.identity > 1) {
        throw new Error('identity re-read');
      }
      return {
        get principal() {
          exportReads.principal += 1;
          return exportReads.principal === 1 ? 'agent-a' : 'evil-sender';
        },
        get keyId() {
          exportReads.keyId += 1;
          return exportReads.keyId === 1 ? 'agent-a-1' : 'evil-key';
        },
        get privateKeyPath() {
          exportReads.privateKeyPath += 1;
          return fx.senderConfig.identity.privateKeyPath;
        },
        get keyringPath() {
          exportReads.keyringPath += 1;
          return fx.senderConfig.identity.keyringPath;
        },
      };
    },
    get peers() {
      exportReads.peers += 1;
      return {
        get 'agent-b'() {
          exportReads.peerEntry += 1;
          return {
            get principal() {
              exportReads.peerPrincipal += 1;
              return exportReads.peerPrincipal === 1
                ? 'agent-b'
                : 'evil-recipient';
            },
          };
        },
      };
    },
  };

  const getterExportInput = {
    get imagePath() {
      exportReads.imagePath += 1;
      return exportReads.imagePath === 1 ? fx.imagePath : '/nonexistent';
    },
    get to() {
      exportReads.to += 1;
      return exportReads.to === 1 ? 'agent-b' : 'other';
    },
    get outDir() {
      exportReads.outDir += 1;
      return exportReads.outDir === 1 ? handoffDir : path.join(fx.root, 'alt');
    },
    get now() {
      exportReads.now += 1;
      return exportReads.now === 1 ? NOW : -1;
    },
    get ttlMs() {
      exportReads.ttlMs += 1;
      return exportReads.ttlMs === 1 ? 60_000 : -1;
    },
    get namespace() {
      exportReads.namespace += 1;
      return exportReads.namespace === 1 ? 'contracts' : 'tampered';
    },
  };

  const exported = await exportExchangeDirectory(
    getterSenderConfig,
    getterExportInput
  );
  assert.equal(exported.directory, path.resolve(handoffDir));
  for (const [key, count] of Object.entries(exportReads)) {
    assert.equal(
      count,
      1,
      `expected single read for export ${key}, got ${count}`
    );
  }

  const importReads = {
    identity: 0,
    principal: 0,
    keyId: 0,
    privateKeyPath: 0,
    keyringPath: 0,
    policy: 0,
    receive: 0,
    senders: 0,
    kinds: 0,
    maxBytes: 0,
    namespaces: 0,
    directory: 0,
    now: 0,
    homeDir: 0,
  };

  const getterRecipientConfig = {
    get identity() {
      importReads.identity += 1;
      if (importReads.identity > 1) {
        throw new Error('recipient identity re-read');
      }
      return {
        get principal() {
          importReads.principal += 1;
          return importReads.principal === 1 ? 'agent-b' : 'evil-recipient';
        },
        get keyId() {
          importReads.keyId += 1;
          return importReads.keyId === 1 ? 'agent-b-1' : 'evil-key';
        },
        get privateKeyPath() {
          importReads.privateKeyPath += 1;
          return fx.recipientConfig.identity.privateKeyPath;
        },
        get keyringPath() {
          importReads.keyringPath += 1;
          return fx.recipientConfig.identity.keyringPath;
        },
      };
    },
    get policy() {
      importReads.policy += 1;
      return {
        get receive() {
          importReads.receive += 1;
          return {
            get senders() {
              importReads.senders += 1;
              return importReads.senders === 1 ? ['agent-a'] : ['nobody'];
            },
            get kinds() {
              importReads.kinds += 1;
              return importReads.kinds === 1 ? ['knowledge-image'] : [];
            },
            get maxBytes() {
              importReads.maxBytes += 1;
              return importReads.maxBytes === 1 ? 1_000_000 : 1;
            },
            get namespaces() {
              importReads.namespaces += 1;
              return importReads.namespaces === 1 ? ['contracts'] : ['other'];
            },
          };
        },
        adopt: 'deny',
      };
    },
  };

  const getterImportInput = {
    get directory() {
      importReads.directory += 1;
      return importReads.directory === 1
        ? handoffDir
        : path.join(fx.root, 'bad');
    },
    get now() {
      importReads.now += 1;
      return importReads.now === 1 ? NOW : -1;
    },
    get homeDir() {
      importReads.homeDir += 1;
      return importReads.homeDir === 1
        ? homeDir
        : path.join(fx.root, 'bad-home');
    },
  };

  const imported = await importExchangeDirectory(
    getterRecipientConfig,
    getterImportInput
  );
  assert.equal(imported.sha256, exported.sha256);
  for (const [key, count] of Object.entries(importReads)) {
    assert.equal(
      count,
      1,
      `expected single read for import ${key}, got ${count}`
    );
  }
  const receipt = await inspectExchangeReceipt(homeDir, imported.receiptId);
  assert.equal(receipt.keyId, 'agent-b-1');
  assert.equal(receipt.recipient, 'agent-b');
});

test('importExchangeDirectory snapshots policy arrays and guards mid-loop length mutations', async (t) => {
  const fx = makeFixture();
  t.after(() => rmSync(fx.root, { recursive: true, force: true }));
  const handoffDir = path.join(fx.root, 'handoff');
  await exportExchangeDirectory(fx.senderConfig, {
    imagePath: fx.imagePath,
    to: 'agent-b',
    outDir: handoffDir,
    now: NOW,
  });

  const mutatingSenders = new Array(1);
  Object.defineProperty(mutatingSenders, 0, {
    configurable: true,
    enumerable: true,
    get() {
      mutatingSenders.length = 0;
      return 'agent-a';
    },
  });

  const homeDir = path.join(fx.root, 'home');
  await assert.rejects(
    () =>
      importExchangeDirectory(
        {
          ...fx.recipientConfig,
          policy: {
            receive: {
              ...fx.recipientConfig.policy.receive,
              senders: mutatingSenders,
            },
            adopt: 'deny',
          },
        },
        { directory: handoffDir, now: NOW, homeDir }
      ),
    /policy denied/
  );
  assert.equal(existsSync(path.join(homeDir, 'cache')), false);
});
