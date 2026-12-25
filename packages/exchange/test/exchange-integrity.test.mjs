import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { request as httpsRequest } from 'node:https';
import { isIP } from 'node:net';
import {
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
  canonicalCbor,
  createKnowledgeExchangeDecisionV1,
  createKnowledgeExchangeOfferV1,
  createKnowledgeImageV5,
  decodeKnowledgeExchangeOfferV1,
  describeKnowledgeExchangeArtifactV1,
  digestDomain,
  encodeKnowledgeExchangeDecisionV1,
  encodeKnowledgeExchangeOfferV1,
  exchangeOfferRootV1,
  signKnowledgeExchangeDecisionWithEd25519,
  signKnowledgeExchangeOfferWithEd25519,
} from '@knolo/core';
import {
  loadExchangeIdentity,
  verifyExchangeReceiptSignature,
} from '../dist/identity.js';
import { httpsJson } from '../dist/http.js';
import {
  adoptExchangeReceipt,
  exportExchangeDirectory,
  importExchangeDirectory,
  inspectExchangeReceipt,
  loadExchangeConfig,
  loadRelayConfig,
  publishExchangeOffer,
  pullExchangeOffer,
  startExchangeRelay,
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

test('direct exchange server verifies stored offers fail-closed on expiry, not-before, revocation, tampering, and file swap', async () => {
  const dir = path.join(fixture.root, 'server-offer-integrity');
  mkdirSync(dir, { recursive: true });
  const store = path.join(dir, 'store');
  const senderHome = path.join(dir, 'sender-home');
  const keyringPath = path.join(dir, 'keyring-revoking.json');
  const keyringDoc = JSON.parse(readFileSync(fixture.keyring, 'utf8'));
  for (const key of keyringDoc.keys) {
    if (key.principal === 'agent-a') key.revokedAt = NOW + 5_000;
  }
  writeFileSync(keyringPath, JSON.stringify(keyringDoc));

  const senderConfig = writeHostConfig(dir, 'sender', {
    principal: 'agent-a',
    peerName: 'agent-b',
    peerUrl: 'https://127.0.0.1:9',
    store,
    senders: ['agent-b'],
    keyringPath,
  });
  const recipientConfig = writeHostConfig(dir, 'recipient', {
    principal: 'agent-b',
    peerName: 'agent-a',
    peerUrl: 'https://127.0.0.1:9',
    store: path.join(dir, 'recipient-store'),
    senders: ['agent-a'],
    keyringPath,
  });

  let currentNow = NOW;
  const server = await startExchangeServer(senderConfig, {
    homeDir: senderHome,
    now: () => currentNow,
  });

  try {
    const bytes = imageBytes('server-integrity-payload');
    const imagePath = path.join(dir, 'image.knolo');
    writeFileSync(imagePath, bytes);
    const described = describeKnowledgeExchangeArtifactV1(bytes);
    const published = await publishExchangeOffer(senderConfig, {
      imagePath,
      to: 'agent-b',
      now: NOW,
      ttlMs: 10_000,
    });
    const offerFile = path.join(store, 'offers', `${published.offerId}.cbor`);
    const originalOfferBytes = readFileSync(offerFile);
    const offer = decodeKnowledgeExchangeOfferV1(
      new Uint8Array(originalOfferBytes)
    );
    const recipientIdentity = await loadExchangeIdentity(recipientConfig);

    // 1. Revoked sender key (at NOW + 5_000, before offer expiresAt NOW + 10_000)
    // must fail closed on GET offer, POST decision, and GET blob.
    currentNow = NOW + 5_000;
    const revokedDecision = await signDecision(
      offer,
      recipientIdentity.privateKey,
      'agent-b-1',
      NOW + 5_000,
      NOW + 9_000,
      1
    );
    const getRevokedOffer = await httpsJson(
      `${server.url}/v1/offers/${published.offerId}`,
      { method: 'GET', caPath: fixture.cert }
    );
    assert.equal(getRevokedOffer.status, 401);
    assert.equal(parseErrorCode(getRevokedOffer.body), 'revoked-key');

    const postRevokedDecision = await httpsJson(
      `${server.url}/v1/offers/${published.offerId}/decision`,
      {
        method: 'POST',
        body: revokedDecision,
        headers: { 'content-type': 'application/cbor' },
        caPath: fixture.cert,
      }
    );
    assert.equal(postRevokedDecision.status, 401);
    assert.equal(parseErrorCode(postRevokedDecision.body), 'revoked-key');

    const getRevokedBlob = await httpsGet(
      `${server.url}/v1/blobs/${described.sha256}`,
      {
        ca: readFileSync(fixture.cert),
        headers: {
          'knolo-decision': Buffer.from(revokedDecision).toString('base64url'),
        },
      }
    );
    assert.equal(getRevokedBlob.status, 401);
    assert.equal(parseErrorCode(getRevokedBlob.body), 'revoked-key');
    assert.equal(fileCount(path.join(store, 'decisions')), 0);
    assert.equal(fileCount(path.join(store, 'served')), 0);

    // 2. Expired offer (at NOW + 15_000) with a non-revoked keyring and a fresh
    // decision valid at NOW + 15_000..NOW + 30_000 must still fail closed (410).
    await server.close();
    const activeSenderConfig = writeHostConfig(dir, 'sender-active', {
      principal: 'agent-a',
      peerName: 'agent-b',
      peerUrl: 'https://127.0.0.1:9',
      store,
      senders: ['agent-b'],
    });
    const server2 = await startExchangeServer(activeSenderConfig, {
      homeDir: senderHome,
      now: () => currentNow,
    });
    try {
      currentNow = NOW + 15_000;
      const freshDecisionAfterExpiry = await signDecision(
        offer,
        recipientIdentity.privateKey,
        'agent-b-1',
        NOW + 15_000,
        NOW + 30_000,
        2
      );
      const getExpiredOffer = await httpsJson(
        `${server2.url}/v1/offers/${published.offerId}`,
        { method: 'GET', caPath: fixture.cert }
      );
      assert.equal(getExpiredOffer.status, 410);
      assert.equal(parseErrorCode(getExpiredOffer.body), 'expired');

      const postExpiredOfferDecision = await httpsJson(
        `${server2.url}/v1/offers/${published.offerId}/decision`,
        {
          method: 'POST',
          body: freshDecisionAfterExpiry,
          headers: { 'content-type': 'application/cbor' },
          caPath: fixture.cert,
        }
      );
      assert.equal(postExpiredOfferDecision.status, 410);
      assert.equal(parseErrorCode(postExpiredOfferDecision.body), 'expired');

      const getExpiredOfferBlob = await httpsGet(
        `${server2.url}/v1/blobs/${described.sha256}`,
        {
          ca: readFileSync(fixture.cert),
          headers: {
            'knolo-decision': Buffer.from(freshDecisionAfterExpiry).toString(
              'base64url'
            ),
          },
        }
      );
      assert.equal(getExpiredOfferBlob.status, 410);
      assert.equal(parseErrorCode(getExpiredOfferBlob.body), 'expired');
      assert.equal(fileCount(path.join(store, 'decisions')), 0);
      assert.equal(fileCount(path.join(store, 'served')), 0);
      assert.equal(fileCount(path.join(senderHome, 'exchange', 'receipts')), 0);

      // 3. Not-yet-valid offer (now < offer.issuedAt) must fail closed (410).
      currentNow = NOW - 1_000;
      const earlyDecision = await signDecision(
        offer,
        recipientIdentity.privateKey,
        'agent-b-1',
        NOW - 1_000,
        NOW + 5_000,
        3
      );
      const getEarlyOffer = await httpsJson(
        `${server2.url}/v1/offers/${published.offerId}`,
        { method: 'GET', caPath: fixture.cert }
      );
      assert.equal(getEarlyOffer.status, 410);
      assert.equal(parseErrorCode(getEarlyOffer.body), 'expired');

      const postEarlyDecision = await httpsJson(
        `${server2.url}/v1/offers/${published.offerId}/decision`,
        {
          method: 'POST',
          body: earlyDecision,
          headers: { 'content-type': 'application/cbor' },
          caPath: fixture.cert,
        }
      );
      assert.equal(postEarlyDecision.status, 410);
      assert.equal(parseErrorCode(postEarlyDecision.body), 'expired');

      const getEarlyBlob = await httpsGet(
        `${server2.url}/v1/blobs/${described.sha256}`,
        {
          ca: readFileSync(fixture.cert),
          headers: {
            'knolo-decision': Buffer.from(earlyDecision).toString('base64url'),
          },
        }
      );
      assert.equal(getEarlyBlob.status, 410);
      assert.equal(parseErrorCode(getEarlyBlob.body), 'expired');

      // 4. Tampered offer signature on disk must fail closed (401 signature).
      currentNow = NOW;
      const tamperedOffer = {
        ...offer,
        signature: new Uint8Array(64).fill(9),
      };
      writeFileSync(offerFile, encodeKnowledgeExchangeOfferV1(tamperedOffer));
      const decisionForTampered = await signDecision(
        tamperedOffer,
        recipientIdentity.privateKey,
        'agent-b-1',
        NOW,
        NOW + 5_000,
        4
      );
      const getTamperedOffer = await httpsJson(
        `${server2.url}/v1/offers/${published.offerId}`,
        { method: 'GET', caPath: fixture.cert }
      );
      assert.equal(getTamperedOffer.status, 401);
      assert.equal(parseErrorCode(getTamperedOffer.body), 'signature');

      const postTamperedDecision = await httpsJson(
        `${server2.url}/v1/offers/${published.offerId}/decision`,
        {
          method: 'POST',
          body: decisionForTampered,
          headers: { 'content-type': 'application/cbor' },
          caPath: fixture.cert,
        }
      );
      assert.equal(postTamperedDecision.status, 401);
      assert.equal(parseErrorCode(postTamperedDecision.body), 'signature');

      const getTamperedBlob = await httpsGet(
        `${server2.url}/v1/blobs/${described.sha256}`,
        {
          ca: readFileSync(fixture.cert),
          headers: {
            'knolo-decision':
              Buffer.from(decisionForTampered).toString('base64url'),
          },
        }
      );
      assert.equal(getTamperedBlob.status, 401);
      assert.equal(parseErrorCode(getTamperedBlob.body), 'signature');

      // 5. Swapped offer file under a different offerId filename must fail closed.
      writeFileSync(offerFile, originalOfferBytes);
      const swappedOfferId = `sha256-${'e'.repeat(64)}`;
      writeFileSync(
        path.join(store, 'offers', `${swappedOfferId}.cbor`),
        originalOfferBytes
      );
      const getSwappedOffer = await httpsJson(
        `${server2.url}/v1/offers/${swappedOfferId}`,
        { method: 'GET', caPath: fixture.cert }
      );
      assert.equal(getSwappedOffer.status, 400);
      assert.equal(parseErrorCode(getSwappedOffer.body), 'binding');

      const validDecision = await signDecision(
        offer,
        recipientIdentity.privateKey,
        'agent-b-1',
        NOW,
        NOW + 5_000,
        5
      );
      const postSwappedDecision = await httpsJson(
        `${server2.url}/v1/offers/${swappedOfferId}/decision`,
        {
          method: 'POST',
          body: validDecision,
          headers: { 'content-type': 'application/cbor' },
          caPath: fixture.cert,
        }
      );
      assert.equal(postSwappedDecision.status, 400);
      assert.equal(parseErrorCode(postSwappedDecision.body), 'binding');

      // 6. Foreign-sender offer placed in the store must fail closed (403).
      const outsiderConfig = writeHostConfig(dir, 'outsider', {
        principal: 'agent-c',
        peerName: 'agent-b',
        peerUrl: 'https://127.0.0.1:9',
        store: path.join(dir, 'outsider-store'),
        senders: ['agent-b'],
      });
      const outsiderIdentity = await loadExchangeIdentity(outsiderConfig);
      const foreignOffer = await signKnowledgeExchangeOfferWithEd25519(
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
          nonce: new Uint8Array(16).fill(21),
          issuedAt: NOW,
          expiresAt: NOW + 10_000,
        }),
        outsiderIdentity.privateKey,
        globalThis.crypto
      );
      writeFileSync(
        path.join(store, 'offers', `${foreignOffer.offerId}.cbor`),
        encodeKnowledgeExchangeOfferV1(foreignOffer)
      );
      const foreignDecision = await signDecision(
        foreignOffer,
        recipientIdentity.privateKey,
        'agent-b-1',
        NOW,
        NOW + 5_000,
        22
      );
      const getForeignOffer = await httpsJson(
        `${server2.url}/v1/offers/${foreignOffer.offerId}`,
        { method: 'GET', caPath: fixture.cert }
      );
      assert.equal(getForeignOffer.status, 403);
      assert.equal(
        parseErrorCode(getForeignOffer.body),
        'unauthorized-recipient'
      );

      const postForeignDecision = await httpsJson(
        `${server2.url}/v1/offers/${foreignOffer.offerId}/decision`,
        {
          method: 'POST',
          body: foreignDecision,
          headers: { 'content-type': 'application/cbor' },
          caPath: fixture.cert,
        }
      );
      assert.equal(postForeignDecision.status, 403);
      assert.equal(
        parseErrorCode(postForeignDecision.body),
        'unauthorized-recipient'
      );

      const getForeignBlob = await httpsGet(
        `${server2.url}/v1/blobs/${described.sha256}`,
        {
          ca: readFileSync(fixture.cert),
          headers: {
            'knolo-decision':
              Buffer.from(foreignDecision).toString('base64url'),
          },
        }
      );
      assert.equal(getForeignBlob.status, 403);
      assert.equal(
        parseErrorCode(getForeignBlob.body),
        'unauthorized-recipient'
      );
    } finally {
      await server2.close();
    }
  } finally {
    await server.close().catch(() => undefined);
  }
});

test('direct exchange server refuses decisions whose expiresAt exceeds offer.expiresAt', async () => {
  const dir = path.join(fixture.root, 'server-decision-expiry-cap');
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
    const bytes = imageBytes('decision-expiry-cap');
    const imagePath = path.join(dir, 'image.knolo');
    writeFileSync(imagePath, bytes);
    const described = describeKnowledgeExchangeArtifactV1(bytes);
    const published = await publishExchangeOffer(senderConfig, {
      imagePath,
      to: 'agent-b',
      now: NOW,
      ttlMs: 10_000,
    });
    const offer = decodeKnowledgeExchangeOfferV1(
      new Uint8Array(
        readFileSync(path.join(store, 'offers', `${published.offerId}.cbor`))
      )
    );
    const recipientIdentity = await loadExchangeIdentity(recipientConfig);
    const overlongDecision = await signDecision(
      offer,
      recipientIdentity.privateKey,
      'agent-b-1',
      NOW,
      offer.expiresAt + 60_000,
      6
    );
    const postOverlong = await httpsJson(
      `${server.url}/v1/offers/${published.offerId}/decision`,
      {
        method: 'POST',
        body: overlongDecision,
        headers: { 'content-type': 'application/cbor' },
        caPath: fixture.cert,
      }
    );
    assert.equal(postOverlong.status, 400);
    assert.equal(parseErrorCode(postOverlong.body), 'binding');

    const getOverlongBlob = await httpsGet(
      `${server.url}/v1/blobs/${described.sha256}`,
      {
        ca: readFileSync(fixture.cert),
        headers: {
          'knolo-decision': Buffer.from(overlongDecision).toString('base64url'),
        },
      }
    );
    assert.equal(getOverlongBlob.status, 400);
    assert.equal(parseErrorCode(getOverlongBlob.body), 'binding');
    assert.equal(fileCount(path.join(store, 'decisions')), 0);
    assert.equal(fileCount(path.join(store, 'served')), 0);
    assert.equal(fileCount(path.join(senderHome, 'exchange', 'receipts')), 0);
  } finally {
    await server.close();
  }
});

test('relay enforces offer immutability, decision-to-offer binding, validity windows, and GET offer expiry', async () => {
  const dir = path.join(fixture.root, 'relay-integrity');
  mkdirSync(dir, { recursive: true });
  const senderConfig = writeHostConfig(dir, 'sender', {
    principal: 'agent-a',
    peerName: 'agent-b',
    peerUrl: 'https://127.0.0.1:9',
    store: path.join(dir, 'sender-store'),
    senders: ['agent-b'],
  });
  const recipientConfig = writeHostConfig(dir, 'recipient', {
    principal: 'agent-b',
    peerName: 'agent-a',
    peerUrl: 'https://127.0.0.1:9',
    store: path.join(dir, 'recipient-store'),
    senders: ['agent-a'],
  });
  let currentNow = NOW;
  const relayStore = path.join(dir, 'relay-store');
  mkdirSync(relayStore, { recursive: true });
  const relayConfigFile = path.join(dir, 'relay.json');
  writeFileSync(
    relayConfigFile,
    JSON.stringify({
      listen: '127.0.0.1:0',
      tls: { cert: fixture.cert, key: fixture.key },
      store: relayStore,
      maxBytes: 10_000_000,
      retentionMs: 60_000,
      senders: ['agent-a-1'],
    })
  );
  const relay = await startExchangeRelay(loadRelayConfig(relayConfigFile), {
    now: () => currentNow,
  });

  try {
    const bytes = imageBytes('relay-integrity-payload');
    const imagePath = path.join(dir, 'image.knolo');
    writeFileSync(imagePath, bytes);
    const described = describeKnowledgeExchangeArtifactV1(bytes);
    const published = await publishExchangeOffer(senderConfig, {
      imagePath,
      to: 'agent-b',
      now: NOW,
      ttlMs: 20_000,
      via: relay.url,
    });
    const offerFile = path.join(
      relayStore,
      'offers',
      `${published.offerId}.cbor`
    );
    const originalOfferBytes = readFileSync(offerFile);
    const offer = decodeKnowledgeExchangeOfferV1(
      new Uint8Array(originalOfferBytes)
    );

    // 1. Idempotent re-upload of identical offer bytes succeeds (201), but
    // conflicting bytes for the same offerId (e.g. forged signature overwrite)
    // must fail closed with 409 and leave stored offer bytes untouched.
    const sameResubmit = await httpsJson(`${relay.url}/v1/offers`, {
      method: 'POST',
      body: new Uint8Array(originalOfferBytes),
      headers: { 'content-type': 'application/cbor' },
      caPath: fixture.cert,
    });
    assert.equal(sameResubmit.status, 201);

    const poisonedOfferBytes = encodeKnowledgeExchangeOfferV1({
      ...offer,
      signature: new Uint8Array(64).fill(0x55),
    });
    const poisonResubmit = await httpsJson(`${relay.url}/v1/offers`, {
      method: 'POST',
      body: poisonedOfferBytes,
      headers: { 'content-type': 'application/cbor' },
      caPath: fixture.cert,
    });
    assert.equal(poisonResubmit.status, 409);
    assert.equal(parseErrorCode(poisonResubmit.body), 'offer-mismatch');
    assert.deepEqual(readFileSync(offerFile), originalOfferBytes);

    // 2. Unbound decisions (wrong offerRoot or wrong recipient) must fail closed
    // on both POST /decision and GET /blobs.
    const wrongOfferRootDecision = encodeKnowledgeExchangeDecisionV1(
      rawDecision({
        offerId: offer.offerId,
        offerRoot: `sha256-${'0'.repeat(64)}`,
        sender: offer.sender,
        recipient: offer.recipient,
        issuedAt: NOW,
        expiresAt: NOW + 10_000,
        nonceByte: 11,
      })
    );
    const postWrongRoot = await httpsJson(
      `${relay.url}/v1/offers/${offer.offerId}/decision`,
      {
        method: 'POST',
        body: wrongOfferRootDecision,
        headers: { 'content-type': 'application/cbor' },
        caPath: fixture.cert,
      }
    );
    assert.equal(postWrongRoot.status, 400);
    assert.equal(parseErrorCode(postWrongRoot.body), 'binding');

    const getBlobWrongRoot = await httpsGet(
      `${relay.url}/v1/blobs/${described.sha256}`,
      {
        ca: readFileSync(fixture.cert),
        headers: {
          'knolo-decision': Buffer.from(wrongOfferRootDecision).toString(
            'base64url'
          ),
        },
      }
    );
    assert.equal(getBlobWrongRoot.status, 400);
    assert.equal(parseErrorCode(getBlobWrongRoot.body), 'binding');

    const wrongRecipientDecision = encodeKnowledgeExchangeDecisionV1(
      rawDecision({
        offerId: offer.offerId,
        offerRoot: exchangeOfferRootV1(offer),
        sender: offer.sender,
        recipient: 'agent-c',
        issuedAt: NOW,
        expiresAt: NOW + 10_000,
        nonceByte: 12,
      })
    );
    const postWrongRecipient = await httpsJson(
      `${relay.url}/v1/offers/${offer.offerId}/decision`,
      {
        method: 'POST',
        body: wrongRecipientDecision,
        headers: { 'content-type': 'application/cbor' },
        caPath: fixture.cert,
      }
    );
    assert.equal(postWrongRecipient.status, 400);
    assert.equal(parseErrorCode(postWrongRecipient.body), 'binding');

    const getBlobWrongRecipient = await httpsGet(
      `${relay.url}/v1/blobs/${described.sha256}`,
      {
        ca: readFileSync(fixture.cert),
        headers: {
          'knolo-decision': Buffer.from(wrongRecipientDecision).toString(
            'base64url'
          ),
        },
      }
    );
    assert.equal(getBlobWrongRecipient.status, 400);
    assert.equal(parseErrorCode(getBlobWrongRecipient.body), 'binding');

    const wrongSenderDecision = encodeKnowledgeExchangeDecisionV1(
      rawDecision({
        offerId: offer.offerId,
        offerRoot: exchangeOfferRootV1(offer),
        sender: 'agent-c',
        recipient: offer.recipient,
        issuedAt: NOW,
        expiresAt: NOW + 10_000,
        nonceByte: 23,
      })
    );
    const postWrongSender = await httpsJson(
      `${relay.url}/v1/offers/${offer.offerId}/decision`,
      {
        method: 'POST',
        body: wrongSenderDecision,
        headers: { 'content-type': 'application/cbor' },
        caPath: fixture.cert,
      }
    );
    assert.equal(postWrongSender.status, 400);
    assert.equal(parseErrorCode(postWrongSender.body), 'binding');

    const getBlobWrongSender = await httpsGet(
      `${relay.url}/v1/blobs/${described.sha256}`,
      {
        ca: readFileSync(fixture.cert),
        headers: {
          'knolo-decision':
            Buffer.from(wrongSenderDecision).toString('base64url'),
        },
      }
    );
    assert.equal(getBlobWrongSender.status, 400);
    assert.equal(parseErrorCode(getBlobWrongSender.body), 'binding');

    // 3. Decision expiring after offer.expiresAt while offer is still active
    // must fail closed with 400 binding.
    const recipientIdentity = await loadExchangeIdentity(recipientConfig);
    const overlongDecision = await signDecision(
      offer,
      recipientIdentity.privateKey,
      'agent-b-1',
      NOW,
      offer.expiresAt + 30_000,
      13
    );
    const postOverlong = await httpsJson(
      `${relay.url}/v1/offers/${offer.offerId}/decision`,
      {
        method: 'POST',
        body: overlongDecision,
        headers: { 'content-type': 'application/cbor' },
        caPath: fixture.cert,
      }
    );
    assert.equal(postOverlong.status, 400);
    assert.equal(parseErrorCode(postOverlong.body), 'binding');

    const getBlobOverlong = await httpsGet(
      `${relay.url}/v1/blobs/${described.sha256}`,
      {
        ca: readFileSync(fixture.cert),
        headers: {
          'knolo-decision': Buffer.from(overlongDecision).toString('base64url'),
        },
      }
    );
    assert.equal(getBlobOverlong.status, 400);
    assert.equal(parseErrorCode(getBlobOverlong.body), 'binding');

    // 4. Not-yet-valid offers (issuedAt > now) and not-yet-valid decisions
    // (issuedAt > now) must fail closed with 410 expired.
    const senderIdentity = await loadExchangeIdentity(senderConfig);
    const futureOffer = await signKnowledgeExchangeOfferWithEd25519(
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
        nonce: new Uint8Array(16).fill(14),
        issuedAt: NOW + 5_000,
        expiresAt: NOW + 25_000,
      }),
      senderIdentity.privateKey,
      globalThis.crypto
    );
    const postFutureOffer = await httpsJson(`${relay.url}/v1/offers`, {
      method: 'POST',
      body: encodeKnowledgeExchangeOfferV1(futureOffer),
      headers: { 'content-type': 'application/cbor' },
      caPath: fixture.cert,
    });
    assert.equal(postFutureOffer.status, 410);
    assert.equal(parseErrorCode(postFutureOffer.body), 'expired');

    const futureDecision = await signDecision(
      offer,
      recipientIdentity.privateKey,
      'agent-b-1',
      NOW + 5_000,
      NOW + 15_000,
      15
    );
    const postFutureDecision = await httpsJson(
      `${relay.url}/v1/offers/${offer.offerId}/decision`,
      {
        method: 'POST',
        body: futureDecision,
        headers: { 'content-type': 'application/cbor' },
        caPath: fixture.cert,
      }
    );
    assert.equal(postFutureDecision.status, 410);
    assert.equal(parseErrorCode(postFutureDecision.body), 'expired');

    const getBlobFutureDecision = await httpsGet(
      `${relay.url}/v1/blobs/${described.sha256}`,
      {
        ca: readFileSync(fixture.cert),
        headers: {
          'knolo-decision': Buffer.from(futureDecision).toString('base64url'),
        },
      }
    );
    assert.equal(getBlobFutureDecision.status, 410);
    assert.equal(parseErrorCode(getBlobFutureDecision.body), 'expired');

    // Legitimate pull still succeeds because the original offer stayed intact.
    const validHome = path.join(dir, 'valid-home');
    mkdirSync(validHome, { recursive: true });
    const pulled = await pullExchangeOffer(recipientConfig, {
      offerId: published.offerId,
      from: relay.url,
      now: NOW,
      homeDir: validHome,
    });
    assert.equal(pulled.sha256, described.sha256);

    // 5. GET /v1/offers/:offerId during retentionMs after offer.expiresAt must
    // return 410 expired rather than serving an expired offer.
    currentNow = NOW + 20_000;
    const getExpiredOffer = await httpsJson(
      `${relay.url}/v1/offers/${published.offerId}`,
      { method: 'GET', caPath: fixture.cert }
    );
    assert.equal(getExpiredOffer.status, 410);
    assert.equal(parseErrorCode(getExpiredOffer.body), 'expired');
  } finally {
    await relay.close();
  }
});

test('receipt verification enforces symmetric keyringRoot binding and validates in-memory key timestamps', async () => {
  const dir = path.join(fixture.root, 'receipt-keyring-root');
  mkdirSync(dir, { recursive: true });
  const image = imageBytes('symmetric-keyring-root');
  const imagePath = path.join(dir, 'source.knolo');
  writeFileSync(imagePath, image);

  const senderConfig = writeHostConfig(dir, 'sender', {
    principal: 'agent-a',
    peerName: 'agent-b',
    peerUrl: 'https://127.0.0.1:9',
    store: path.join(dir, 'sender-store'),
    senders: ['agent-b'],
  });
  const recipientWithRoot = writeHostConfig(dir, 'recipient-with-root', {
    principal: 'agent-b',
    peerName: 'agent-a',
    peerUrl: 'https://127.0.0.1:9',
    store: path.join(dir, 'recipient-store'),
    senders: ['agent-a'],
    adopt: 'allow',
  });

  const exported = await exportExchangeDirectory(senderConfig, {
    imagePath,
    to: 'agent-b',
    outDir: path.join(dir, 'handoff'),
    now: NOW,
  });
  const home = path.join(dir, 'recipient-home');
  const imported = await importExchangeDirectory(recipientWithRoot, {
    directory: exported.directory,
    now: NOW,
    homeDir: home,
  });
  const receipt = await inspectExchangeReceipt(
    home,
    imported.receiptId,
    recipientWithRoot,
    NOW
  );
  assert.equal(receipt.keyringRoot, KEYRING_ROOT);

  // Keyring omitting keyringRoot must fail closed when receipt carries keyringRoot.
  const noRootKeyringPath = path.join(dir, 'keyring-no-root.json');
  const parsedKeyring = JSON.parse(readFileSync(fixture.keyring, 'utf8'));
  delete parsedKeyring.keyringRoot;
  writeFileSync(noRootKeyringPath, JSON.stringify(parsedKeyring));

  const recipientWithoutRoot = writeHostConfig(dir, 'recipient-without-root', {
    principal: 'agent-b',
    peerName: 'agent-a',
    peerUrl: 'https://127.0.0.1:9',
    store: path.join(dir, 'recipient-no-root-store'),
    senders: ['agent-a'],
    keyringPath: noRootKeyringPath,
    adopt: 'allow',
  });

  await assert.rejects(
    () =>
      inspectExchangeReceipt(
        home,
        imported.receiptId,
        recipientWithoutRoot,
        NOW
      ),
    /keyring root mismatch/
  );
  const adoptedStore = path.join(dir, 'adopted.knolo');
  await assert.rejects(
    () =>
      adoptExchangeReceipt(recipientWithoutRoot, {
        receiptId: imported.receiptId,
        storePath: adoptedStore,
        homeDir: home,
        now: NOW,
      }),
    /keyring root mismatch/
  );
  assert.equal(existsSync(adoptedStore), false);

  // Direct verifyExchangeReceiptSignature must reject malformed in-memory key timestamps.
  const identity = await loadExchangeIdentity(recipientWithRoot);
  for (const badFields of [
    { revokedAt: Number.NaN },
    { notBefore: -1 },
    { notAfter: 1.5 },
    { notBefore: NOW + 10, notAfter: NOW + 10 },
  ]) {
    const mutatedKeyring = {
      ...identity.keyring,
      keys: identity.keyring.keys.map((key) =>
        key.principal === 'agent-b' ? { ...key, ...badFields } : key
      ),
    };
    await assert.rejects(
      () => verifyExchangeReceiptSignature(receipt, mutatedKeyring, NOW),
      /keyring .* (is malformed|must be before)/
    );
  }
});

function rawDecision({
  offerId,
  offerRoot,
  sender,
  recipient,
  issuedAt,
  expiresAt,
  nonceByte,
}) {
  const nonce = new Uint8Array(16).fill(nonceByte);
  const decisionId = digestDomain(
    'exchange-decision-id',
    canonicalCbor({
      decision: 'accept',
      expiresAt,
      issuedAt,
      nonce,
      offerId,
      offerRoot,
      recipient,
      sender,
      version: 1,
    })
  );
  return {
    version: 1,
    kind: 'exchange-decision',
    decisionId,
    decision: 'accept',
    offerId,
    offerRoot,
    sender,
    recipient,
    algorithm: 'Ed25519',
    keyId: 'agent-b-1',
    keyringRoot: KEYRING_ROOT,
    nonce,
    issuedAt,
    expiresAt,
    signature: new Uint8Array(64).fill(1),
  };
}

async function signDecision(
  offer,
  privateKey,
  keyId,
  issuedAt,
  expiresAt,
  nonceByte
) {
  const decision = await signKnowledgeExchangeDecisionWithEd25519(
    createKnowledgeExchangeDecisionV1({
      offer,
      decision: 'accept',
      algorithm: 'Ed25519',
      keyId,
      keyringRoot: KEYRING_ROOT,
      nonce: new Uint8Array(16).fill(nonceByte),
      issuedAt,
      expiresAt,
    }),
    privateKey,
    globalThis.crypto
  );
  return encodeKnowledgeExchangeDecisionV1(decision);
}

function parseErrorCode(body) {
  return JSON.parse(Buffer.from(body).toString('utf8')).code;
}

function fileCount(dir) {
  if (!existsSync(dir)) return 0;
  return readdirSync(dir).length;
}

function imageBytes(text) {
  return createKnowledgeImageV5({
    objects: [
      { kind: 'metadata', bytes: new TextEncoder().encode(text), meta: {} },
    ],
  }).bytes;
}

function writeHostConfig(
  dir,
  name,
  {
    principal,
    peerName,
    peerUrl,
    store,
    senders,
    keyringPath = fixture.keyring,
    adopt = 'deny',
  }
) {
  const file = path.join(dir, `${name}.json`);
  writeFileSync(
    file,
    JSON.stringify({
      identity: {
        principal,
        keyId: `${principal}-1`,
        privateKeyPath: fixture.pems[principal],
        keyringPath,
      },
      listen: '127.0.0.1:0',
      tls: { cert: fixture.cert, key: fixture.key, ca: fixture.cert },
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
        adopt,
      },
    })
  );
  return loadExchangeConfig(file);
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

function resolveOpenSslBinary() {
  if (process.platform !== 'win32') return 'openssl';
  const candidates = [
    path.join(
      process.env.ProgramFiles ?? 'C:\\Program Files',
      'Git',
      'usr',
      'bin',
      'openssl.exe'
    ),
    path.join(
      process.env.ProgramFiles ?? 'C:\\Program Files',
      'Git',
      'mingw64',
      'bin',
      'openssl.exe'
    ),
    'openssl.exe',
  ];
  return candidates.find((candidate) => existsSync(candidate)) ?? 'openssl';
}

async function createFixture() {
  const root = mkdtempSync(path.join(tmpdir(), 'knolo-exchange-integrity-'));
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
