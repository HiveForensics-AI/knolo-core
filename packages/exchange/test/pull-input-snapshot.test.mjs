import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import test from 'node:test';
import { pullExchangeOffer } from '../dist/client.js';
import { offerClaimPath } from '../dist/paths.js';

const OFFER_A = `sha256-${'a'.repeat(64)}`;
const OFFER_B = `sha256-${'b'.repeat(64)}`;
const NOW = 1_700_000_000_000;

function makeExoticInstances() {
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
  const boxedNumber = Object.setPrototypeOf(new Number(1), Object.prototype);
  const boxedBoolean = Object.setPrototypeOf(
    new Boolean(true),
    Object.prototype
  );
  const boxedString = Object.setPrototypeOf(new String('x'), Object.prototype);

  return [
    null,
    'invalid',
    123,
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
    boxedNumber,
    boxedBoolean,
    boxedString,
  ];
}

function makeValidConfig(identity) {
  return {
    identity,
    tls: {},
    peers: {
      'agent-a': {
        principal: 'agent-a',
        keyId: 'agent-a-1',
        url: 'https://127.0.0.1:1',
      },
    },
    policy: {
      receive: {
        senders: ['agent-a'],
        kinds: ['knowledge-image'],
        maxBytes: 1024 * 1024,
        namespaces: [],
      },
      adopt: 'deny',
    },
  };
}

function makeValidInput(homeDir) {
  return {
    offerId: OFFER_A,
    from: 'https://127.0.0.1:1',
    now: NOW,
    homeDir,
    ttlMs: 30_000,
  };
}

async function createTempIdentity(dir) {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const rawPub = publicKey
    .export({ format: 'der', type: 'spki' })
    .subarray(-32);
  const privPem = privateKey.export({ format: 'pem', type: 'pkcs8' });
  const privateKeyPath = path.join(dir, 'agent-b.pem');
  const keyringPath = path.join(dir, 'keyring.json');
  await writeFile(privateKeyPath, privPem, 'utf8');
  await writeFile(
    keyringPath,
    JSON.stringify({
      keys: [
        {
          principal: 'agent-b',
          keyId: 'agent-b-1',
          publicKey: Buffer.from(rawPub).toString('base64'),
        },
      ],
    }),
    'utf8'
  );
  return {
    principal: 'agent-b',
    keyId: 'agent-b-1',
    privateKeyPath,
    keyringPath,
  };
}

test('pullExchangeOffer rejects exotic built-ins and prototype-stripped Errors for config and input', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'knolo-pull-exotic-'));
  try {
    const identity = await createTempIdentity(dir);
    const validConfig = makeValidConfig(identity);
    const validInput = makeValidInput(dir);

    for (const exotic of makeExoticInstances()) {
      await assert.rejects(
        () => pullExchangeOffer(exotic, validInput),
        /config must be an object/
      );
      await assert.rejects(
        () => pullExchangeOffer(validConfig, exotic),
        /pull input must be an object/
      );
      await assert.rejects(
        () =>
          pullExchangeOffer({ ...validConfig, identity: exotic }, validInput),
        /identity config is malformed/
      );
      await assert.rejects(
        () => pullExchangeOffer({ ...validConfig, tls: exotic }, validInput),
        /tls config is malformed/
      );
      await assert.rejects(
        () => pullExchangeOffer({ ...validConfig, policy: exotic }, validInput),
        /policy config is malformed/
      );
      await assert.rejects(
        () =>
          pullExchangeOffer(
            { ...validConfig, policy: { receive: exotic, adopt: 'deny' } },
            validInput
          ),
        /receive policy is malformed/
      );
      await assert.rejects(
        () =>
          pullExchangeOffer(
            { ...validConfig, peers: exotic },
            { ...validInput, from: 'agent-a' }
          ),
        /peers config is malformed/
      );
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('pullExchangeOffer ignores inherited prototype properties on input and config', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'knolo-pull-proto-'));
  try {
    const identity = await createTempIdentity(dir);
    const validConfig = makeValidConfig(identity);

    const inheritedInput = Object.create(makeValidInput(dir));
    await assert.rejects(
      () => pullExchangeOffer(validConfig, inheritedInput),
      /Malformed V5 exchange offer id/
    );

    const inheritedConfig = Object.create(validConfig);
    await assert.rejects(
      () => pullExchangeOffer(inheritedConfig, makeValidInput(dir)),
      /identity config is malformed/
    );

    const inheritedPeersConfig = {
      ...validConfig,
      peers: Object.create({
        'agent-a': validConfig.peers['agent-a'],
      }),
    };
    await assert.rejects(
      () =>
        pullExchangeOffer(inheritedPeersConfig, {
          ...makeValidInput(dir),
          from: 'agent-a',
        }),
      /peer was not configured/
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('pullExchangeOffer rejects -0, NaN, non-integer, and overflowing now/ttlMs values', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'knolo-pull-nums-'));
  try {
    const identity = await createTempIdentity(dir);
    const validConfig = makeValidConfig(identity);

    for (const badNow of [-0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      await assert.rejects(
        () =>
          pullExchangeOffer(validConfig, {
            ...makeValidInput(dir),
            now: badNow,
          }),
        /pull now must be/
      );
    }

    for (const badTtl of [
      -0,
      0,
      -10,
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.MAX_SAFE_INTEGER,
    ]) {
      await assert.rejects(
        () =>
          pullExchangeOffer(validConfig, {
            ...makeValidInput(dir),
            ttlMs: badTtl,
          }),
        /pull ttlMs must be/
      );
    }

    // Default ttlMs (300_000) combined with MAX_SAFE_INTEGER must also fail overflow check.
    await assert.rejects(
      () =>
        pullExchangeOffer(validConfig, {
          offerId: OFFER_A,
          from: 'https://127.0.0.1:1',
          now: Number.MAX_SAFE_INTEGER,
          homeDir: dir,
        }),
      /pull ttlMs must be/
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('pullExchangeOffer snapshots input and config getters in a single pass and cleans up the claimed offerId on failure', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'knolo-pull-snapshot-'));
  try {
    const identity = await createTempIdentity(dir);
    const reads = {
      offerId: 0,
      from: 0,
      now: 0,
      homeDir: 0,
      ttlMs: 0,
      identity: 0,
      tls: 0,
      policy: 0,
      receive: 0,
      peers: 0,
      peerEntry: 0,
      peerUrl: 0,
    };

    const getterInput = {
      get offerId() {
        reads.offerId += 1;
        return reads.offerId === 1 ? OFFER_A : OFFER_B;
      },
      get from() {
        reads.from += 1;
        return reads.from === 1 ? 'agent-a' : 'https://evil.example';
      },
      get now() {
        reads.now += 1;
        return reads.now === 1 ? NOW : -1;
      },
      get homeDir() {
        reads.homeDir += 1;
        return reads.homeDir === 1 ? dir : path.join(dir, 'other');
      },
      get ttlMs() {
        reads.ttlMs += 1;
        return reads.ttlMs === 1 ? 30_000 : -1;
      },
    };

    const getterConfig = {
      get identity() {
        reads.identity += 1;
        return identity;
      },
      get tls() {
        reads.tls += 1;
        return {};
      },
      get policy() {
        reads.policy += 1;
        return {
          get receive() {
            reads.receive += 1;
            return {
              senders: ['agent-a'],
              kinds: ['knowledge-image'],
              maxBytes: 1024 * 1024,
              namespaces: [],
            };
          },
          adopt: 'deny',
        };
      },
      get peers() {
        reads.peers += 1;
        return {
          get 'agent-a'() {
            reads.peerEntry += 1;
            return {
              principal: 'agent-a',
              keyId: 'agent-a-1',
              get url() {
                reads.peerUrl += 1;
                return 'https://127.0.0.1:1';
              },
            };
          },
        };
      },
    };

    // Connection to 127.0.0.1:1 fails after claiming OFFER_A; catch must abandon OFFER_A cleanly.
    await assert.rejects(() => pullExchangeOffer(getterConfig, getterInput));

    for (const [key, count] of Object.entries(reads)) {
      assert.equal(count, 1, `expected single read for ${key}, got ${count}`);
    }
    assert.equal(existsSync(offerClaimPath(dir, OFFER_A)), false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
