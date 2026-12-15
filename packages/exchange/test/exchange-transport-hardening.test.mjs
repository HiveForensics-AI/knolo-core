import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createServer, request as httpsRequest } from 'node:https';
import {
  chmodSync,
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
  createKnowledgeExchangeOfferV1,
  createKnowledgeImageV5,
  decodeKnowledgeExchangeOfferV1,
  describeKnowledgeExchangeArtifactV1,
  encodeKnowledgeExchangeDecisionV1,
  encodeKnowledgeExchangeOfferV1,
  signKnowledgeExchangeDecisionWithEd25519,
  signKnowledgeExchangeOfferWithEd25519,
} from '@knolo/core';
import { loadExchangeIdentity } from '../dist/identity.js';
import { httpsJson } from '../dist/http.js';
import {
  loadExchangeConfig,
  publishExchangeOffer,
  pullExchangeOffer,
  startExchangeServer,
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

test('configured adminToken is enforced on loopback POST /v1/offers', async () => {
  const dir = path.join(fixture.root, 'admin-token-loopback');
  mkdirSync(dir, { recursive: true });
  const store = path.join(dir, 'store');
  const senderHome = path.join(dir, 'sender-home');
  const adminToken = 'exchange-admin-secret-token';
  const senderConfig = writeHostConfig(dir, 'sender', {
    principal: 'agent-a',
    peerName: 'agent-b',
    peerUrl: 'https://127.0.0.1:9',
    store,
    senders: ['agent-b'],
    adminToken,
  });

  const server = await startExchangeServer(senderConfig, {
    homeDir: senderHome,
    now: () => NOW,
  });

  try {
    const bytes = imageBytes('admin-token-payload');
    const described = describeKnowledgeExchangeArtifactV1(bytes);
    mkdirSync(path.join(store, 'blobs'), { recursive: true });
    writeFileSync(
      path.join(store, 'blobs', `${described.sha256}.knolo`),
      bytes
    );

    const senderIdentity = await loadExchangeIdentity(senderConfig);
    const offer = await signKnowledgeExchangeOfferWithEd25519(
      createKnowledgeExchangeOfferV1({
        sender: 'agent-a',
        recipient: 'agent-b',
        artifactKind: 'knowledge-image',
        sha256: described.sha256,
        stateRoot: described.stateRoot,
        sizeBytes: described.sizeBytes,
        algorithm: 'Ed25519',
        keyId: 'agent-a-1',
        keyringRoot: KEYRING_ROOT,
        nonce: new Uint8Array(16).fill(1),
        issuedAt: NOW,
        expiresAt: NOW + 60_000,
      }),
      senderIdentity.privateKey,
      globalThis.crypto
    );
    const offerWire = encodeKnowledgeExchangeOfferV1(offer);
    const offerFile = path.join(store, 'offers', `${offer.offerId}.cbor`);

    // 1. Missing Authorization header from loopback must fail closed (401).
    const noAuth = await httpsJson(`${server.url}/v1/offers`, {
      method: 'POST',
      body: offerWire,
      headers: { 'content-type': 'application/cbor' },
      caPath: fixture.cert,
    });
    assert.equal(noAuth.status, 401);
    assert.equal(parseErrorCode(noAuth.body), 'unauthenticated');
    assert.equal(existsSync(offerFile), false);

    // 2. Wrong Bearer token from loopback must fail closed (401).
    const wrongAuth = await httpsJson(`${server.url}/v1/offers`, {
      method: 'POST',
      body: offerWire,
      headers: {
        'content-type': 'application/cbor',
        authorization: 'Bearer wrong-token',
      },
      caPath: fixture.cert,
    });
    assert.equal(wrongAuth.status, 401);
    assert.equal(parseErrorCode(wrongAuth.body), 'unauthenticated');
    assert.equal(existsSync(offerFile), false);

    // 3. Valid Bearer token via publishExchangeOffer must succeed.
    const imagePath = path.join(dir, 'image.knolo');
    writeFileSync(imagePath, bytes);
    const published = await publishExchangeOffer(senderConfig, {
      imagePath,
      to: 'agent-b',
      now: NOW,
    });
    assert.equal(
      existsSync(path.join(store, 'offers', `${published.offerId}.cbor`)),
      true
    );
  } finally {
    await server.close();
  }

  // 4. Programmatic empty or whitespace-only adminToken must fail closed (401).
  for (const [label, blankToken] of [
    ['empty', ''],
    ['whitespace', '   '],
  ]) {
    const blankDir = path.join(dir, `blank-${label}`);
    mkdirSync(blankDir, { recursive: true });
    const blankStore = path.join(blankDir, 'store');
    const blankConfig = {
      ...senderConfig,
      storePath: blankStore,
      adminToken: blankToken,
    };
    const blankServer = await startExchangeServer(blankConfig, {
      homeDir: path.join(blankDir, 'home'),
      now: () => NOW,
    });
    try {
      const res = await httpsJson(`${blankServer.url}/v1/offers`, {
        method: 'POST',
        body: new Uint8Array([1, 2, 3]),
        headers: {
          'content-type': 'application/cbor',
          authorization: `Bearer ${blankToken}`,
        },
        caPath: fixture.cert,
      });
      assert.equal(
        res.status,
        401,
        `programmatic ${label} adminToken must return 401`
      );
      assert.equal(parseErrorCode(res.body), 'unauthenticated');
    } finally {
      await blankServer.close();
    }
  }
});

test('concurrent full GET /v1/blobs requests with the same decision serve once and reject rivals with 409 replay', async () => {
  const dir = path.join(fixture.root, 'concurrent-blob-replay');
  mkdirSync(dir, { recursive: true });
  const store = path.join(dir, 'store');
  const senderHome = path.join(dir, 'sender-home');
  const senderConfig = writeHostConfig(dir, 'sender', {
    principal: 'agent-a',
    peerName: 'agent-b',
    peerUrl: 'https://127.0.0.1:9',
    store,
    senders: ['agent-b'],
  });
  const recipientConfig = writeHostConfig(dir, 'recipient', {
    principal: 'agent-b',
    peerName: 'agent-a',
    peerUrl: 'https://127.0.0.1:9',
    store: path.join(dir, 'recipient-store'),
    senders: ['agent-a'],
  });

  const server = await startExchangeServer(senderConfig, {
    homeDir: senderHome,
    now: () => NOW,
  });

  try {
    const bytes = imageBytes('concurrent-replay-payload');
    const described = describeKnowledgeExchangeArtifactV1(bytes);
    const imagePath = path.join(dir, 'image.knolo');
    writeFileSync(imagePath, bytes);
    const published = await publishExchangeOffer(senderConfig, {
      imagePath,
      to: 'agent-b',
      now: NOW,
      ttlMs: 60_000,
    });

    const offer = decodeKnowledgeExchangeOfferV1(
      new Uint8Array(
        readFileSync(path.join(store, 'offers', `${published.offerId}.cbor`))
      )
    );
    const recipientIdentity = await loadExchangeIdentity(recipientConfig);
    const decision = await signKnowledgeExchangeDecisionWithEd25519(
      createKnowledgeExchangeDecisionV1({
        offer,
        decision: 'accept',
        algorithm: 'Ed25519',
        keyId: 'agent-b-1',
        keyringRoot: KEYRING_ROOT,
        nonce: new Uint8Array(16).fill(2),
        issuedAt: NOW,
        expiresAt: NOW + 30_000,
      }),
      recipientIdentity.privateKey,
      globalThis.crypto
    );
    const decisionWire = encodeKnowledgeExchangeDecisionV1(decision);
    const decisionHeader = Buffer.from(decisionWire).toString('base64url');
    const ca = readFileSync(fixture.cert);

    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        httpsGet(`${server.url}/v1/blobs/${described.sha256}`, {
          ca,
          headers: { 'knolo-decision': decisionHeader },
        })
      )
    );

    const okResults = results.filter((res) => res.status === 200);
    const replayResults = results.filter((res) => res.status === 409);
    assert.equal(okResults.length, 1);
    assert.equal(replayResults.length, 7);
    assert.deepEqual(okResults[0].body, Buffer.from(bytes));
    for (const replay of replayResults) {
      assert.equal(parseErrorCode(replay.body), 'replay');
    }
    assert.equal(fileCount(path.join(senderHome, 'exchange', 'receipts')), 1);
    assert.equal(fileCount(path.join(store, 'served')), 1);

    // Re-posting an already-served decision must also fail closed with 409 replay.
    const repost = await httpsJson(
      `${server.url}/v1/offers/${published.offerId}/decision`,
      {
        method: 'POST',
        body: decisionWire,
        headers: { 'content-type': 'application/cbor' },
        caPath: fixture.cert,
      }
    );
    assert.equal(repost.status, 409);
    assert.equal(parseErrorCode(repost.body), 'replay');
  } finally {
    await server.close();
  }
});

test('concurrent full 200 and Range 206 GET /v1/blobs requests reject the Range rival with 409 replay', async () => {
  const dir = path.join(fixture.root, 'concurrent-full-and-range-replay');
  mkdirSync(dir, { recursive: true });
  const store = path.join(dir, 'store');
  const senderHome = path.join(dir, 'sender-home');
  const senderConfig = writeHostConfig(dir, 'sender', {
    principal: 'agent-a',
    peerName: 'agent-b',
    peerUrl: 'https://127.0.0.1:9',
    store,
    senders: ['agent-b'],
  });
  const recipientConfig = writeHostConfig(dir, 'recipient', {
    principal: 'agent-b',
    peerName: 'agent-a',
    peerUrl: 'https://127.0.0.1:9',
    store: path.join(dir, 'recipient-store'),
    senders: ['agent-a'],
  });

  const ca = readFileSync(fixture.cert);
  let targetSha256;
  let decisionHeader;
  let rangePromises = [];
  let firedConcurrentRanges = false;
  let serverUrl = '';

  const server = await startExchangeServer(senderConfig, {
    homeDir: senderHome,
    now: () => {
      if (!firedConcurrentRanges && decisionHeader && targetSha256) {
        firedConcurrentRanges = true;
        rangePromises = Array.from({ length: 4 }, () =>
          httpsGet(`${serverUrl}/v1/blobs/${targetSha256}`, {
            ca,
            headers: {
              'knolo-decision': decisionHeader,
              range: 'bytes=0-15',
            },
          })
        );
      }
      return NOW;
    },
  });
  serverUrl = server.url;

  try {
    const bytes = imageBytes('c'.repeat(256 * 1024));
    const described = describeKnowledgeExchangeArtifactV1(bytes);
    targetSha256 = described.sha256;
    const imagePath = path.join(dir, 'image.knolo');
    writeFileSync(imagePath, bytes);
    const published = await publishExchangeOffer(senderConfig, {
      imagePath,
      to: 'agent-b',
      now: NOW,
      ttlMs: 60_000,
    });
    const offer = decodeKnowledgeExchangeOfferV1(
      new Uint8Array(
        readFileSync(path.join(store, 'offers', `${published.offerId}.cbor`))
      )
    );
    const recipientIdentity = await loadExchangeIdentity(recipientConfig);
    const decision = await signKnowledgeExchangeDecisionWithEd25519(
      createKnowledgeExchangeDecisionV1({
        offer,
        decision: 'accept',
        algorithm: 'Ed25519',
        keyId: 'agent-b-1',
        keyringRoot: KEYRING_ROOT,
        nonce: new Uint8Array(16).fill(6),
        issuedAt: NOW,
        expiresAt: NOW + 30_000,
      }),
      recipientIdentity.privateKey,
      globalThis.crypto
    );
    decisionHeader = Buffer.from(
      encodeKnowledgeExchangeDecisionV1(decision)
    ).toString('base64url');

    const fullRes = await httpsGet(
      `${server.url}/v1/blobs/${described.sha256}`,
      {
        ca,
        headers: { 'knolo-decision': decisionHeader },
      }
    );
    assert.equal(firedConcurrentRanges, true);
    const concurrentRanges = await Promise.all(rangePromises);
    assert.equal(fullRes.status, 200);
    assert.deepEqual(fullRes.body, Buffer.from(bytes));
    for (const rangeRes of concurrentRanges) {
      assert.equal(rangeRes.status, 409);
      assert.equal(parseErrorCode(rangeRes.body), 'replay');
    }

    // A subsequent Range request after the full serve must also fail with 409 replay.
    const lateRange = await httpsGet(
      `${server.url}/v1/blobs/${described.sha256}`,
      {
        ca,
        headers: {
          'knolo-decision': decisionHeader,
          range: 'bytes=0-15',
        },
      }
    );
    assert.equal(lateRange.status, 409);
    assert.equal(parseErrorCode(lateRange.body), 'replay');
    assert.equal(fileCount(path.join(senderHome, 'exchange', 'receipts')), 1);
    assert.equal(fileCount(path.join(store, 'served')), 1);
  } finally {
    await server.close();
  }
});

test('server returns clean 413 oversized for oversized bodies and 416 for duplicate Range headers', async () => {
  const dir = path.join(fixture.root, 'oversized-and-range');
  mkdirSync(dir, { recursive: true });
  const store = path.join(dir, 'store');
  const senderHome = path.join(dir, 'sender-home');
  const senderConfig = writeHostConfig(dir, 'sender', {
    principal: 'agent-a',
    peerName: 'agent-b',
    peerUrl: 'https://127.0.0.1:9',
    store,
    senders: ['agent-b'],
  });
  const recipientConfig = writeHostConfig(dir, 'recipient', {
    principal: 'agent-b',
    peerName: 'agent-a',
    peerUrl: 'https://127.0.0.1:9',
    store: path.join(dir, 'recipient-store'),
    senders: ['agent-a'],
  });

  const server = await startExchangeServer(senderConfig, {
    homeDir: senderHome,
    now: () => NOW,
  });

  try {
    const bytes = imageBytes('oversized-body-test');
    const described = describeKnowledgeExchangeArtifactV1(bytes);
    const imagePath = path.join(dir, 'image.knolo');
    writeFileSync(imagePath, bytes);
    const published = await publishExchangeOffer(senderConfig, {
      imagePath,
      to: 'agent-b',
      now: NOW,
      ttlMs: 60_000,
    });
    const offer = decodeKnowledgeExchangeOfferV1(
      new Uint8Array(
        readFileSync(path.join(store, 'offers', `${published.offerId}.cbor`))
      )
    );

    // 1. Oversized body with Content-Length > 1 MiB must receive HTTP 413 cleanly.
    const oversizedPayload = new Uint8Array(1024 * 1024 + 1);
    const withLength = await httpsRaw(
      `${server.url}/v1/offers/${published.offerId}/decision`,
      {
        method: 'POST',
        ca: readFileSync(fixture.cert),
        headers: {
          'content-type': 'application/cbor',
          'content-length': String(oversizedPayload.length),
        },
        body: oversizedPayload,
      }
    );
    assert.equal(withLength.status, 413);
    assert.equal(parseErrorCode(withLength.body), 'oversized');

    // 2. Oversized chunked body (no Content-Length) must also receive HTTP 413 cleanly.
    const chunked = await httpsRaw(
      `${server.url}/v1/offers/${published.offerId}/decision`,
      {
        method: 'POST',
        ca: readFileSync(fixture.cert),
        headers: {
          'content-type': 'application/cbor',
          'transfer-encoding': 'chunked',
        },
        chunks: [
          Buffer.alloc(512 * 1024, 1),
          Buffer.alloc(512 * 1024, 2),
          Buffer.alloc(16, 3),
        ],
      }
    );
    assert.equal(chunked.status, 413);
    assert.equal(parseErrorCode(chunked.body), 'oversized');
    assert.equal(fileCount(path.join(store, 'decisions')), 0);

    // 3. Duplicate Range headers on GET /v1/blobs must fail closed with 416 range.
    const recipientIdentity = await loadExchangeIdentity(recipientConfig);
    const decision = await signKnowledgeExchangeDecisionWithEd25519(
      createKnowledgeExchangeDecisionV1({
        offer,
        decision: 'accept',
        algorithm: 'Ed25519',
        keyId: 'agent-b-1',
        keyringRoot: KEYRING_ROOT,
        nonce: new Uint8Array(16).fill(3),
        issuedAt: NOW,
        expiresAt: NOW + 30_000,
      }),
      recipientIdentity.privateKey,
      globalThis.crypto
    );
    const dupRange = await httpsGet(
      `${server.url}/v1/blobs/${described.sha256}`,
      {
        ca: readFileSync(fixture.cert),
        headers: {
          'knolo-decision': Buffer.from(
            encodeKnowledgeExchangeDecisionV1(decision)
          ).toString('base64url'),
          range: ['bytes=0-10', 'bytes=11-20'],
        },
      }
    );
    assert.equal(dupRange.status, 416);
    assert.equal(parseErrorCode(dupRange.body), 'range');
  } finally {
    await server.close();
  }
});

test('pullExchangeOffer binds configured peer principal and rejects credentials/query/fragment base URLs', async () => {
  const dir = path.join(fixture.root, 'peer-binding-and-url');
  mkdirSync(dir, { recursive: true });
  const bytes = imageBytes('peer-binding-payload');
  const described = describeKnowledgeExchangeArtifactV1(bytes);
  const imagePath = path.join(dir, 'image.knolo');
  writeFileSync(imagePath, bytes);

  // Create a validly signed offer from agent-c to agent-b.
  const senderCConfig = writeHostConfig(dir, 'sender-c', {
    principal: 'agent-c',
    peerName: 'agent-b',
    peerUrl: 'https://127.0.0.1:9',
    store: path.join(dir, 'sender-c-store'),
    senders: ['agent-b'],
  });
  const senderCIdentity = await loadExchangeIdentity(senderCConfig);
  const offerFromC = await signKnowledgeExchangeOfferWithEd25519(
    createKnowledgeExchangeOfferV1({
      sender: 'agent-c',
      recipient: 'agent-b',
      artifactKind: 'knowledge-image',
      sha256: described.sha256,
      stateRoot: described.stateRoot,
      sizeBytes: described.sizeBytes,
      algorithm: 'Ed25519',
      keyId: 'agent-c-1',
      keyringRoot: KEYRING_ROOT,
      nonce: new Uint8Array(16).fill(4),
      issuedAt: NOW,
      expiresAt: NOW + 60_000,
    }),
    senderCIdentity.privateKey,
    globalThis.crypto
  );
  const offerFromCWire = encodeKnowledgeExchangeOfferV1(offerFromC);

  const seenRoutes = [];
  const peerServer = createServer(
    { cert: readFileSync(fixture.cert), key: readFileSync(fixture.key) },
    (request, response) => {
      seenRoutes.push(`${request.method} ${request.url}`);
      if (
        request.method === 'GET' &&
        request.url === `/v1/offers/${offerFromC.offerId}`
      ) {
        response.writeHead(200, {
          'content-type': 'application/cbor',
          'content-length': String(offerFromCWire.length),
        });
        response.end(Buffer.from(offerFromCWire));
        return;
      }
      if (
        request.method === 'POST' &&
        request.url === `/v1/offers/${offerFromC.offerId}/decision`
      ) {
        request.resume();
        const body = Buffer.from(JSON.stringify({ decisionId: 'ok' }));
        response.writeHead(200, {
          'content-type': 'application/json',
          'content-length': String(body.length),
        });
        response.end(body);
        return;
      }
      if (
        request.method === 'GET' &&
        request.url === `/v1/blobs/${described.sha256}`
      ) {
        response.writeHead(200, {
          'content-type': 'application/octet-stream',
          'content-length': String(bytes.length),
        });
        response.end(Buffer.from(bytes));
        return;
      }
      response.writeHead(404);
      response.end();
    }
  );
  await new Promise((resolve) => peerServer.listen(0, '127.0.0.1', resolve));
  const address = peerServer.address();
  const peerUrl = `https://127.0.0.1:${address.port}`;

  try {
    // Recipient trusts both agent-a and agent-c, and maps peer name "agent-a" to peerUrl.
    const recipientConfig = writeHostConfig(dir, 'recipient', {
      principal: 'agent-b',
      peerName: 'agent-a',
      peerUrl,
      store: path.join(dir, 'recipient-store'),
      senders: ['agent-a', 'agent-c'],
    });

    // 1. Pulling by configured peer name "agent-a" must reject an offer signed by "agent-c"
    //    BEFORE signing or posting any decision to peerUrl.
    const namedHome = path.join(dir, 'named-home');
    await assert.rejects(
      () =>
        pullExchangeOffer(recipientConfig, {
          offerId: offerFromC.offerId,
          from: 'agent-a',
          now: NOW,
          homeDir: namedHome,
        }),
      /configured peer/
    );
    assert.deepEqual(seenRoutes, [`GET /v1/offers/${offerFromC.offerId}`]);
    assert.equal(existsSync(path.join(namedHome, 'cache')), false);
    assert.equal(existsSync(path.join(namedHome, 'exchange')), false);

    // 2. Pulling the same offer via an explicit HTTPS relay URL still succeeds.
    const urlHome = path.join(dir, 'url-home');
    const pulled = await pullExchangeOffer(recipientConfig, {
      offerId: offerFromC.offerId,
      from: peerUrl,
      now: NOW,
      homeDir: urlHome,
    });
    assert.equal(pulled.sha256, described.sha256);

    // 3. Base URLs with credentials, query strings, or fragments (including bare ?/#) must fail closed.
    for (const badUrl of [
      `https://user:pass@127.0.0.1:${address.port}`,
      `https://127.0.0.1:${address.port}?extra=1`,
      `https://127.0.0.1:${address.port}#frag`,
      `https://127.0.0.1:${address.port}?`,
      `https://127.0.0.1:${address.port}#`,
      `https://127.0.0.1:${address.port}/?`,
      `https://127.0.0.1:${address.port}/#`,
      `https://127.0.0.1:${address.port}/relay?`,
      `https://127.0.0.1:${address.port}/relay#`,
    ]) {
      await assert.rejects(
        () =>
          pullExchangeOffer(recipientConfig, {
            offerId: offerFromC.offerId,
            from: badUrl,
            now: NOW,
            homeDir: path.join(dir, 'bad-url-home'),
          }),
        /must be https/
      );
      await assert.rejects(
        () =>
          publishExchangeOffer(senderCConfig, {
            imagePath,
            to: 'agent-b',
            now: NOW,
            via: badUrl,
          }),
        /must be https/
      );
    }
  } finally {
    peerServer.closeAllConnections();
    await new Promise((resolve) => peerServer.close(resolve));
  }
});

test('downloadBlob rejects 3xx redirects, invalid 206 Content-Range, and oversized Content-Length without corrupting partial files', async () => {
  const dir = path.join(fixture.root, 'blob-resume-hardening');
  mkdirSync(dir, { recursive: true });
  const bytes = imageBytes('r'.repeat(400));
  const described = describeKnowledgeExchangeArtifactV1(bytes);
  assert.ok(bytes.length > 64);

  const senderConfig = writeHostConfig(dir, 'sender', {
    principal: 'agent-a',
    peerName: 'agent-b',
    peerUrl: 'https://127.0.0.1:9',
    store: path.join(dir, 'sender-store'),
    senders: ['agent-b'],
  });
  const senderIdentity = await loadExchangeIdentity(senderConfig);
  const offer = await signKnowledgeExchangeOfferWithEd25519(
    createKnowledgeExchangeOfferV1({
      sender: 'agent-a',
      recipient: 'agent-b',
      artifactKind: 'knowledge-image',
      sha256: described.sha256,
      stateRoot: described.stateRoot,
      sizeBytes: described.sizeBytes,
      algorithm: 'Ed25519',
      keyId: 'agent-a-1',
      keyringRoot: KEYRING_ROOT,
      nonce: new Uint8Array(16).fill(5),
      issuedAt: NOW,
      expiresAt: NOW + 60_000,
    }),
    senderIdentity.privateKey,
    globalThis.crypto
  );
  const offerWire = encodeKnowledgeExchangeOfferV1(offer);

  let mode = 'redirect';
  const server = createServer(
    { cert: readFileSync(fixture.cert), key: readFileSync(fixture.key) },
    (request, response) => {
      if (
        request.method === 'GET' &&
        request.url === `/v1/offers/${offer.offerId}`
      ) {
        response.writeHead(200, {
          'content-type': 'application/cbor',
          'content-length': String(offerWire.length),
        });
        response.end(Buffer.from(offerWire));
        return;
      }
      if (
        request.method === 'POST' &&
        request.url === `/v1/offers/${offer.offerId}/decision`
      ) {
        request.resume();
        const body = Buffer.from(JSON.stringify({ decisionId: 'ok' }));
        response.writeHead(200, {
          'content-type': 'application/json',
          'content-length': String(body.length),
        });
        response.end(body);
        return;
      }
      if (
        request.method === 'GET' &&
        request.url === `/v1/blobs/${described.sha256}`
      ) {
        if (mode === 'redirect') {
          const body = Buffer.from('Found. Redirecting to https://evil.test');
          response.writeHead(302, {
            location: 'https://evil.test/blob',
            'content-length': String(body.length),
          });
          response.end(body);
          return;
        }
        if (mode === '206-missing-range') {
          const slice = Buffer.from(bytes.subarray(48));
          response.writeHead(206, {
            'content-type': 'application/octet-stream',
            'content-length': String(slice.length),
          });
          response.end(slice);
          return;
        }
        if (mode === '206-wrong-start') {
          const slice = Buffer.from(bytes.subarray(0, 100));
          response.writeHead(206, {
            'content-type': 'application/octet-stream',
            'content-length': String(slice.length),
            'content-range': `bytes 0-99/${bytes.length}`,
          });
          response.end(slice);
          return;
        }
        if (mode === '206-wrong-total') {
          const slice = Buffer.from(bytes.subarray(48));
          response.writeHead(206, {
            'content-type': 'application/octet-stream',
            'content-length': String(slice.length),
            'content-range': `bytes 48-${bytes.length - 1}/${bytes.length + 100}`,
          });
          response.end(slice);
          return;
        }
        if (mode === '200-oversized-length') {
          response.writeHead(200, {
            'content-type': 'application/octet-stream',
            'content-length': String(bytes.length + 100),
          });
          response.end(Buffer.alloc(bytes.length + 100, 0xaa));
          return;
        }
        if (mode === '200-short-cl') {
          const shortBody = Buffer.alloc(10, 0xbb);
          response.writeHead(200, {
            'content-type': 'application/octet-stream',
            'content-length': String(shortBody.length),
          });
          response.end(shortBody);
          return;
        }
        if (mode === '206-short-cl') {
          const shortBody = Buffer.alloc(10, 0xcc);
          response.writeHead(206, {
            'content-type': 'application/octet-stream',
            'content-length': String(shortBody.length),
            'content-range': `bytes 48-${bytes.length - 1}/${bytes.length}`,
          });
          response.end(shortBody);
          return;
        }
        if (mode === '200-chunked-oversized-first') {
          response.writeHead(200, {
            'content-type': 'application/octet-stream',
            'transfer-encoding': 'chunked',
          });
          response.end(Buffer.alloc(bytes.length + 32, 0xdd));
          return;
        }
        if (mode === '200-chunked-oversized-second') {
          response.writeHead(200, {
            'content-type': 'application/octet-stream',
            'transfer-encoding': 'chunked',
          });
          response.write(Buffer.alloc(32, 0xee));
          setTimeout(() => {
            if (!response.destroyed) {
              response.end(Buffer.alloc(bytes.length, 0xef));
            }
          }, 15);
          return;
        }
        if (mode === '200-cl-exact-immediate-rst') {
          response.writeHead(200, {
            'content-type': 'application/octet-stream',
            'content-length': String(bytes.length),
          });
          response.flushHeaders();
          response.socket?.destroy();
          return;
        }
        if (mode === '200-chunked-empty') {
          response.writeHead(200, {
            'content-type': 'application/octet-stream',
            'transfer-encoding': 'chunked',
          });
          response.end();
          return;
        }
        if (mode === '200-chunked-short') {
          response.writeHead(200, {
            'content-type': 'application/octet-stream',
            'transfer-encoding': 'chunked',
          });
          response.end(Buffer.alloc(16, 0xab));
          return;
        }
        if (mode === '206-chunked-short') {
          response.writeHead(206, {
            'content-type': 'application/octet-stream',
            'transfer-encoding': 'chunked',
            'content-range': `bytes 48-${bytes.length - 1}/${bytes.length}`,
          });
          response.end(Buffer.alloc(16, 0xac));
          return;
        }
        if (mode === '200-overwrite-existing-valid') {
          assert.equal(request.headers.range, 'bytes=48-');
          response.writeHead(200, {
            'content-type': 'application/octet-stream',
            'content-length': String(bytes.length),
          });
          response.end(Buffer.from(bytes));
          return;
        }
        if (mode === 'disk-write-error') {
          mkdirSync(diskErrorPartial, { recursive: true });
          response.writeHead(200, {
            'content-type': 'application/octet-stream',
            'content-length': String(bytes.length),
          });
          response.write(Buffer.from(bytes.subarray(0, 64)));
          setTimeout(() => {
            if (!response.destroyed) {
              response.end(Buffer.from(bytes.subarray(64)));
            }
          }, 25);
          return;
        }
        if (mode === 'disk-write-error-206') {
          rmSync(diskError206Partial, { force: true });
          mkdirSync(diskError206Partial, { recursive: true });
          const slice = Buffer.from(bytes.subarray(48));
          response.writeHead(206, {
            'content-type': 'application/octet-stream',
            'content-length': String(slice.length),
            'content-range': `bytes 48-${bytes.length - 1}/${bytes.length}`,
          });
          response.write(slice.subarray(0, 32));
          setTimeout(() => {
            if (!response.destroyed) {
              response.end(slice.subarray(32));
            }
          }, 25);
          return;
        }
        if (mode === 'disk-write-error-206-readonly') {
          const slice = Buffer.from(bytes.subarray(48));
          response.writeHead(206, {
            'content-type': 'application/octet-stream',
            'content-length': String(slice.length),
            'content-range': `bytes 48-${bytes.length - 1}/${bytes.length}`,
          });
          response.write(slice.subarray(0, 32));
          setTimeout(() => {
            if (!response.destroyed) {
              response.end(slice.subarray(32));
            }
          }, 25);
          return;
        }
        if (mode === '200-staging-rename-fail') {
          rmSync(renameFailPartial, { force: true });
          mkdirSync(renameFailPartial, { recursive: true });
          response.writeHead(200, {
            'content-type': 'application/octet-stream',
            'content-length': String(bytes.length),
          });
          response.end(Buffer.from(bytes));
          return;
        }
        if (mode === 'valid-resume') {
          assert.equal(request.headers.range, 'bytes=48-');
          const slice = Buffer.from(bytes.subarray(48));
          response.writeHead(206, {
            'content-type': 'application/octet-stream',
            'content-length': String(slice.length),
            'content-range': `bytes 48-${bytes.length - 1}/${bytes.length}`,
          });
          response.end(slice);
          return;
        }
      }
      response.writeHead(404);
      response.end();
    }
  );
  const diskErrorHome = path.join(dir, 'home-disk-error');
  const diskErrorPartial = path.join(
    diskErrorHome,
    'exchange',
    'partial',
    `${offer.offerId}.part`
  );
  const diskError206Home = path.join(dir, 'home-disk-error-206');
  const diskError206Partial = path.join(
    diskError206Home,
    'exchange',
    'partial',
    `${offer.offerId}.part`
  );
  const readOnly206Home = path.join(dir, 'home-disk-error-206-readonly');
  const readOnly206Partial = path.join(
    readOnly206Home,
    'exchange',
    'partial',
    `${offer.offerId}.part`
  );
  const renameFailHome = path.join(dir, 'home-rename-fail');
  const renameFailPartialDir = path.join(renameFailHome, 'exchange', 'partial');
  const renameFailPartial = path.join(
    renameFailPartialDir,
    `${offer.offerId}.part`
  );
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const peerUrl = `https://127.0.0.1:${address.port}`;

  try {
    const recipientConfig = writeHostConfig(dir, 'recipient', {
      principal: 'agent-b',
      peerName: 'agent-a',
      peerUrl,
      store: path.join(dir, 'recipient-store'),
      senders: ['agent-a'],
    });
    const home = path.join(dir, 'home');
    const partialDir = path.join(home, 'exchange', 'partial');
    const partial = path.join(partialDir, `${offer.offerId}.part`);
    const validPrefix = Buffer.from(bytes.subarray(0, 48));
    mkdirSync(partialDir, { recursive: true });
    writeFileSync(partial, validPrefix);

    const cases = [
      { name: 'redirect', pattern: /unexpected blob response status 302/ },
      { name: '206-missing-range', pattern: /content-range/i },
      { name: '206-wrong-start', pattern: /content-range/i },
      { name: '206-wrong-total', pattern: /content-range/i },
      { name: '200-oversized-length', pattern: /interrupted/i },
      { name: '200-short-cl', pattern: /interrupted/i },
      { name: '206-short-cl', pattern: /interrupted/i },
      { name: '200-chunked-oversized-first', pattern: /interrupted/i },
      { name: '200-chunked-oversized-second', pattern: /interrupted/i },
      { name: '200-cl-exact-immediate-rst', pattern: /interrupted/i },
      { name: '200-chunked-empty', pattern: /interrupted/i },
      { name: '200-chunked-short', pattern: /interrupted/i },
    ];

    for (const entry of cases) {
      mode = entry.name;
      await assert.rejects(
        () =>
          pullExchangeOffer(recipientConfig, {
            offerId: offer.offerId,
            from: 'agent-a',
            now: NOW,
            homeDir: home,
          }),
        entry.pattern,
        `expected failure for mode ${entry.name}`
      );
      assert.deepEqual(
        readFileSync(partial),
        validPrefix,
        `partial file must remain intact after mode ${entry.name}`
      );
      assert.deepEqual(
        readdirSync(partialDir),
        [`${offer.offerId}.part`],
        `no staging tmp files may remain after mode ${entry.name}`
      );
    }

    // Chunked 206 short clean EOF must fail closed without accepting truncated bytes.
    const short206Home = path.join(dir, 'home-206-chunked-short');
    const short206Partial = path.join(
      short206Home,
      'exchange',
      'partial',
      `${offer.offerId}.part`
    );
    mkdirSync(path.dirname(short206Partial), { recursive: true });
    writeFileSync(short206Partial, validPrefix);
    mode = '206-chunked-short';
    await assert.rejects(
      () =>
        pullExchangeOffer(recipientConfig, {
          offerId: offer.offerId,
          from: 'agent-a',
          now: NOW,
          homeDir: short206Home,
        }),
      /interrupted/i
    );

    // Valid full 200 OK replacing an existing .part must atomically stage and commit.
    const overwriteHome = path.join(dir, 'home-200-overwrite');
    const overwritePartialDir = path.join(overwriteHome, 'exchange', 'partial');
    const overwritePartial = path.join(
      overwritePartialDir,
      `${offer.offerId}.part`
    );
    mkdirSync(overwritePartialDir, { recursive: true });
    writeFileSync(overwritePartial, Buffer.alloc(48, 0xff));
    mode = '200-overwrite-existing-valid';
    const overwritten = await pullExchangeOffer(recipientConfig, {
      offerId: offer.offerId,
      from: 'agent-a',
      now: NOW,
      homeDir: overwriteHome,
    });
    assert.equal(overwritten.sha256, described.sha256);
    assert.deepEqual(readFileSync(overwritten.cachePath), Buffer.from(bytes));
    assert.equal(existsSync(overwritePartial), false);
    assert.equal(fileCount(overwritePartialDir), 0);

    // Mid-stream disk write errors inside createWriteAt (both lazy truncate and open('r+'))
    // must reject cleanly without unhandledRejection.
    const unhandled = [];
    const onUnhandled = (reason) => unhandled.push(reason);
    process.on('unhandledRejection', onUnhandled);
    try {
      mode = 'disk-write-error';
      await assert.rejects(
        () =>
          pullExchangeOffer(recipientConfig, {
            offerId: offer.offerId,
            from: 'agent-a',
            now: NOW,
            homeDir: diskErrorHome,
          }),
        /EISDIR|EINVAL|EPERM|EACCES|EBUSY/i
      );

      mkdirSync(path.dirname(diskError206Partial), { recursive: true });
      writeFileSync(diskError206Partial, validPrefix);
      mode = 'disk-write-error-206';
      await assert.rejects(
        () =>
          pullExchangeOffer(recipientConfig, {
            offerId: offer.offerId,
            from: 'agent-a',
            now: NOW,
            homeDir: diskError206Home,
          }),
        /EISDIR|EINVAL|EPERM|EACCES|EBUSY/i
      );

      if (typeof process.getuid !== 'function' || process.getuid() !== 0) {
        mkdirSync(path.dirname(readOnly206Partial), { recursive: true });
        writeFileSync(readOnly206Partial, validPrefix);
        chmodSync(readOnly206Partial, 0o444);
        mode = 'disk-write-error-206-readonly';
        try {
          await assert.rejects(
            () =>
              pullExchangeOffer(recipientConfig, {
                offerId: offer.offerId,
                from: 'agent-a',
                now: NOW,
                homeDir: readOnly206Home,
              }),
            /EPERM|EACCES/i
          );
          assert.deepEqual(readFileSync(readOnly206Partial), validPrefix);
        } finally {
          chmodSync(readOnly206Partial, 0o666);
        }
      }

      mkdirSync(renameFailPartialDir, { recursive: true });
      writeFileSync(renameFailPartial, validPrefix);
      mode = '200-staging-rename-fail';
      await assert.rejects(
        () =>
          pullExchangeOffer(recipientConfig, {
            offerId: offer.offerId,
            from: 'agent-a',
            now: NOW,
            homeDir: renameFailHome,
          }),
        /EISDIR|EPERM|EACCES|ENOTEMPTY/i
      );
      assert.deepEqual(readdirSync(renameFailPartialDir), [
        `${offer.offerId}.part`,
      ]);

      await new Promise((resolve) => setTimeout(resolve, 40));
      assert.deepEqual(unhandled, []);
    } finally {
      process.off('unhandledRejection', onUnhandled);
      rmSync(diskErrorPartial, { recursive: true, force: true });
      rmSync(diskError206Partial, { recursive: true, force: true });
      rmSync(readOnly206Partial, { recursive: true, force: true });
      rmSync(renameFailPartial, { recursive: true, force: true });
    }

    // Because every rejected response left the valid prefix untouched,
    // a legitimate 206 resume now succeeds cleanly.
    mode = 'valid-resume';
    const pulled = await pullExchangeOffer(recipientConfig, {
      offerId: offer.offerId,
      from: 'agent-a',
      now: NOW,
      homeDir: home,
    });
    assert.equal(pulled.sha256, described.sha256);
    assert.deepEqual(readFileSync(pulled.cachePath), Buffer.from(bytes));
    assert.equal(existsSync(partial), false);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

function resolveOpenSslBinary() {
  if (process.platform !== 'win32') return 'openssl';
  const pathDirs = (process.env.PATH ?? process.env.Path ?? '')
    .split(path.delimiter)
    .map((dir) => dir.trim().replace(/^"+|"+$/g, ''))
    .filter(Boolean);
  const programFiles = process.env.ProgramFiles ?? 'C:\\Program Files';
  const programFilesX86 =
    process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)';
  const candidates = [
    ...pathDirs.map((dir) => path.join(dir, 'openssl.exe')),
    path.join(programFiles, 'Git', 'usr', 'bin', 'openssl.exe'),
    path.join(programFiles, 'Git', 'mingw64', 'bin', 'openssl.exe'),
    path.join(programFiles, 'OpenSSL-Win64', 'bin', 'openssl.exe'),
    path.join(programFilesX86, 'Git', 'usr', 'bin', 'openssl.exe'),
    path.join(programFilesX86, 'OpenSSL-Win32', 'bin', 'openssl.exe'),
  ];
  return candidates.find((candidate) => existsSync(candidate)) ?? 'openssl';
}

async function createFixture() {
  const root = mkdtempSync(path.join(tmpdir(), 'knolo-exchange-hardening-'));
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
    resolveOpenSslBinary(),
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

function writeHostConfig(
  dir,
  name,
  { principal, peerName, peerUrl, store, senders, adminToken }
) {
  const file = path.join(dir, `${name}.json`);
  writeFileSync(
    file,
    JSON.stringify({
      identity: {
        principal,
        keyId: `${principal}-1`,
        privateKeyPath: fixture.pems[principal],
        keyringPath: fixture.keyring,
      },
      listen: '127.0.0.1:0',
      tls: { cert: fixture.cert, key: fixture.key, ca: fixture.cert },
      ...(adminToken === undefined ? {} : { adminToken }),
      store,
      peers: {
        [peerName]: {
          principal: peerName,
          keyId: `${peerName}-1`,
          url: peerUrl,
        },
      },
      policy: {
        receive: {
          senders,
          kinds: ['knowledge-image'],
          maxBytes: 10_000_000,
          namespaces: [],
        },
        adopt: 'deny',
      },
    })
  );
  return loadExchangeConfig(file);
}

function imageBytes(text) {
  return createKnowledgeImageV5({
    objects: [
      { kind: 'metadata', bytes: new TextEncoder().encode(text), meta: {} },
    ],
  }).bytes;
}

function httpsGet(url, { ca, headers = {} }) {
  const target = new URL(url);
  return new Promise((resolve, reject) => {
    const req = httpsRequest(
      {
        protocol: target.protocol,
        hostname: target.hostname,
        port: target.port,
        path: target.pathname,
        method: 'GET',
        ca,
        headers,
        agent: false,
      },
      (response) => {
        const chunks = [];
        response.on('data', (chunk) => chunks.push(chunk));
        response.on('end', () =>
          resolve({
            status: response.statusCode ?? 0,
            headers: response.headers,
            body: Buffer.concat(chunks),
          })
        );
        response.on('error', reject);
      }
    );
    req.on('error', reject);
    req.end();
  });
}

function httpsRaw(url, { method, ca, headers = {}, body, chunks }) {
  const target = new URL(url);
  return new Promise((resolve, reject) => {
    let settled = false;
    const done = (error, value) => {
      if (settled) return;
      settled = true;
      if (error) reject(error);
      else resolve(value);
    };
    const req = httpsRequest(
      {
        protocol: target.protocol,
        hostname: target.hostname,
        port: target.port,
        path: target.pathname,
        method,
        ca,
        headers,
        agent: false,
      },
      (response) => {
        const received = [];
        response.on('data', (chunk) => received.push(chunk));
        response.on('end', () =>
          done(null, {
            status: response.statusCode ?? 0,
            headers: response.headers,
            body: Buffer.concat(received),
          })
        );
        response.on('error', (error) => done(error));
      }
    );
    req.on('error', (error) => done(error));
    if (body) {
      req.write(Buffer.from(body));
      req.end();
    } else if (chunks) {
      for (const chunk of chunks) req.write(chunk);
      req.end();
    } else {
      req.end();
    }
  });
}

function parseErrorCode(body) {
  return JSON.parse(Buffer.from(body).toString('utf8')).code;
}

function fileCount(dir) {
  if (!existsSync(dir)) return 0;
  return readdirSync(dir).length;
}
