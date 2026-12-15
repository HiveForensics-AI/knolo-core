import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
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
import { createServer, request as httpsRequest } from 'node:https';
import { isIP } from 'node:net';
import { connect as tlsConnect } from 'node:tls';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1,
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
import { headerValue, httpsJson, readLimitedBody } from '../dist/http.js';
import { loadExchangeIdentity } from '../dist/identity.js';
import {
  loadExchangeConfig,
  loadRelayConfig,
  publishExchangeOffer,
  startExchangeRelay,
  sweepRelay,
} from '../dist/index.js';
import {
  readEndpoint,
  writeBytesAtomic,
  writeEndpoint,
} from '../dist/store.js';

const NOW = 1_700_000_000_000;
const KEYRING_ROOT = `sha256-${'ab'.repeat(32)}`;

let fixture;

test.before(async () => {
  fixture = await createFixture();
});

test.after(() => {
  if (fixture) rmSync(fixture.root, { recursive: true, force: true });
});

test('writeBytesAtomic handles concurrent same-path writes without temp collision and cleans up temp files on failure', async () => {
  const dir = path.join(fixture.root, 'store-atomic');
  mkdirSync(dir, { recursive: true });
  const target = path.join(dir, 'concurrent.bin');
  const payloads = Array.from({ length: 24 }, (_, index) =>
    Buffer.alloc(4096, (index + 1) & 0xff)
  );

  await Promise.all(
    payloads.map((payload) => writeBytesAtomic(target, new Uint8Array(payload)))
  );

  const finalBytes = readFileSync(target);
  assert.equal(
    payloads.some((payload) => finalBytes.equals(payload)),
    true,
    'final file bytes must match one complete payload without truncation or corruption'
  );
  const leftoverTemps = readdirSync(dir).filter((name) =>
    name.endsWith('.tmp')
  );
  assert.deepEqual(leftoverTemps, []);

  // Failed rename onto an existing directory must reject AND clean up its temp file.
  const failingDirTarget = path.join(dir, 'target-is-dir');
  mkdirSync(failingDirTarget, { recursive: true });
  await assert.rejects(() =>
    writeBytesAtomic(failingDirTarget, new Uint8Array([1, 2, 3, 4]))
  );
  const leftoverAfterFail = readdirSync(dir).filter((name) =>
    name.endsWith('.tmp')
  );
  assert.deepEqual(leftoverAfterFail, []);

  // Live relay concurrent POST /decision for the same decision must all succeed (no spurious 404).
  const relayDir = path.join(dir, 'relay-concurrent-decision');
  mkdirSync(relayDir, { recursive: true });
  const senderConfig = writeHostConfig(relayDir, 'sender', {
    principal: 'agent-a',
    peerName: 'agent-b',
    peerUrl: 'https://127.0.0.1:9',
    store: path.join(relayDir, 'sender-store'),
    senders: ['agent-b'],
  });
  const recipientConfig = writeHostConfig(relayDir, 'recipient', {
    principal: 'agent-b',
    peerName: 'agent-a',
    peerUrl: 'https://127.0.0.1:9',
    store: path.join(relayDir, 'recipient-store'),
    senders: ['agent-a'],
  });
  const relayStore = path.join(relayDir, 'relay-store');
  const relayConfig = writeRelayConfig(relayDir, relayStore, {
    senders: ['agent-a-1'],
  });
  const relay = await startExchangeRelay(relayConfig, { now: () => NOW });
  try {
    const bytes = imageBytes('concurrent-decision-write');
    const imagePath = path.join(relayDir, 'image.knolo');
    writeFileSync(imagePath, bytes);
    const published = await publishExchangeOffer(senderConfig, {
      imagePath,
      to: 'agent-b',
      now: NOW,
      ttlMs: 30_000,
      via: relay.url,
    });
    const offer = decodeKnowledgeExchangeOfferV1(
      new Uint8Array(
        readFileSync(
          path.join(relayStore, 'offers', `${published.offerId}.cbor`)
        )
      )
    );
    const recipientIdentity = await loadExchangeIdentity(recipientConfig);
    const decisionBytes = await signDecision(
      offer,
      recipientIdentity.privateKey,
      'agent-b-1',
      NOW,
      NOW + 10_000,
      1
    );

    const results = await Promise.all(
      Array.from({ length: 12 }, () =>
        httpsJson(`${relay.url}/v1/offers/${published.offerId}/decision`, {
          method: 'POST',
          body: decisionBytes,
          headers: { 'content-type': 'application/cbor' },
          caPath: fixture.cert,
        })
      )
    );
    for (const res of results) {
      assert.equal(res.status, 200);
    }
    const decisionFiles = readdirSync(path.join(relayStore, 'decisions'));
    assert.equal(
      decisionFiles.some((name) => name.endsWith('.tmp')),
      false
    );
  } finally {
    await relay.close();
  }
});

test('writeEndpoint and readEndpoint strictly validate HTTPS base URLs, normalize slashes, and tolerate UTF-8 BOM', async () => {
  const dir = path.join(fixture.root, 'store-endpoint');
  mkdirSync(dir, { recursive: true });

  const invalidUrls = [
    'http://127.0.0.1:8443',
    'https://',
    'https://user:pass@127.0.0.1:8443',
    'https://user@127.0.0.1:8443',
    'https://127.0.0.1:8443/base?evil=1',
    'https://127.0.0.1:8443/base#frag',
    'https://127.0.0.1:8443?',
    'https://127.0.0.1:8443#',
    'https://[invalid',
    'https://127.0.0.1:8443/path\r\n',
    'https://127.0.0.1:8443/a\tb',
    ' https://127.0.0.1:8443',
  ];

  for (const bad of invalidUrls) {
    const store = path.join(dir, `bad-${Buffer.from(bad).toString('hex')}`);
    mkdirSync(store, { recursive: true });
    await assert.rejects(
      () => writeEndpoint(store, bad),
      /endpoint url must be https/
    );
    writeFileSync(
      path.join(store, 'endpoint.json'),
      `${JSON.stringify({ url: bad })}\n`
    );
    await assert.rejects(
      () => readEndpoint(store),
      /endpoint url must be https/
    );
  }

  const slashStore = path.join(dir, 'slashes');
  await writeEndpoint(slashStore, 'https://127.0.0.1:8443///');
  assert.equal(await readEndpoint(slashStore), 'https://127.0.0.1:8443');

  const ipv6Store = path.join(dir, 'ipv6');
  await writeEndpoint(ipv6Store, 'https://[::1]:8443/');
  assert.equal(await readEndpoint(ipv6Store), 'https://[::1]:8443');

  const bomStore = path.join(dir, 'bom');
  mkdirSync(bomStore, { recursive: true });
  writeFileSync(
    path.join(bomStore, 'endpoint.json'),
    `\uFEFF${JSON.stringify({ url: 'https://127.0.0.1:9443/prefix///' })}\n`
  );
  assert.equal(await readEndpoint(bomStore), 'https://127.0.0.1:9443/prefix');
});

test('readLimitedBody settles on abrupt close/truncation/oversized Content-Length, httpsJson enforces HTTPS, and headerValue isolates prototypes', async () => {
  // 1. Synthetic stream emitting 'close' without 'end' or 'error' must reject promptly (never hang).
  const closeOnly = new EventEmitter();
  closeOnly.headers = {};
  closeOnly.destroyed = false;
  closeOnly.readableAborted = false;
  closeOnly.complete = false;
  closeOnly.destroy = () => {
    closeOnly.destroyed = true;
  };
  const closePromise = readLimitedBody(closeOnly, 1024);
  closeOnly.emit('data', Buffer.from('partial'));
  closeOnly.emit('close');
  await assert.rejects(() => withTimeout(closePromise, 500), /truncated/);

  // 2. Synthetic stream emitting 'end' with complete === false must reject as truncated.
  const incompleteEnd = new EventEmitter();
  incompleteEnd.headers = {};
  incompleteEnd.destroyed = false;
  incompleteEnd.readableAborted = false;
  incompleteEnd.complete = false;
  incompleteEnd.destroy = () => {
    incompleteEnd.destroyed = true;
  };
  const incompletePromise = readLimitedBody(incompleteEnd, 1024);
  incompleteEnd.emit('data', Buffer.from('cut-off'));
  incompleteEnd.emit('end');
  await assert.rejects(() => withTimeout(incompletePromise, 500), /truncated/);

  // 3. Pre-destroyed stream must reject immediately rather than hanging.
  const preDestroyed = new EventEmitter();
  preDestroyed.headers = {};
  preDestroyed.destroyed = true;
  preDestroyed.readableAborted = true;
  preDestroyed.complete = false;
  preDestroyed.destroy = () => {};
  await assert.rejects(
    () => withTimeout(readLimitedBody(preDestroyed, 1024), 500),
    /truncated/
  );

  // 4. Declared oversized Content-Length must fail fast before body chunks arrive.
  let limitNotified = false;
  let destroyedOnLimit = false;
  const oversizedHeaderStream = new EventEmitter();
  oversizedHeaderStream.headers = { 'content-length': '2048' };
  oversizedHeaderStream.destroyed = false;
  oversizedHeaderStream.readableAborted = false;
  oversizedHeaderStream.destroy = () => {
    destroyedOnLimit = true;
    oversizedHeaderStream.destroyed = true;
  };
  await assert.rejects(
    () =>
      withTimeout(
        readLimitedBody(oversizedHeaderStream, 1024, () => {
          limitNotified = true;
        }),
        500
      ),
    /size limit/
  );
  assert.equal(limitNotified, true);
  assert.equal(destroyedOnLimit, true);

  // 4b. Malformed Content-Length and invalid limit must reject upfront.
  for (const badLength of ['not-a-number', '-5', ['10', '20']]) {
    const malformedClStream = new EventEmitter();
    malformedClStream.headers = { 'content-length': badLength };
    malformedClStream.destroyed = false;
    malformedClStream.readableAborted = false;
    malformedClStream.destroy = () => {
      malformedClStream.destroyed = true;
    };
    await assert.rejects(
      () => withTimeout(readLimitedBody(malformedClStream, 1024), 500),
      /content-length is malformed/
    );
    assert.equal(malformedClStream.destroyed, true);
  }
  await assert.rejects(
    () => readLimitedBody(new EventEmitter(), -1),
    /size limit is invalid/
  );

  // 5. Real HTTPS server: declared Content-Length > wire limit stalls after 16 bytes -> httpsJson fails fast.
  //    And abrupt socket destruction mid-body -> httpsJson rejects cleanly.
  const server = createServer(
    {
      cert: readFileSync(fixture.cert),
      key: readFileSync(fixture.key),
    },
    (request, response) => {
      if (request.url === '/oversized-cl') {
        response.writeHead(200, {
          'content-type': 'application/octet-stream',
          'content-length': String(KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1 + 1024),
        });
        response.write(Buffer.alloc(16, 1));
        return;
      }
      if (request.url === '/abrupt-close') {
        response.writeHead(200, {
          'content-type': 'application/octet-stream',
          'content-length': '4096',
        });
        response.write(Buffer.alloc(16, 2), () => {
          response.socket?.destroy();
        });
        return;
      }
      response.writeHead(404);
      response.end();
    }
  );
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  try {
    await assert.rejects(
      () =>
        withTimeout(
          httpsJson(`https://127.0.0.1:${port}/oversized-cl`, {
            method: 'GET',
            caPath: fixture.cert,
          }),
          1500
        ),
      /size limit/
    );
    await assert.rejects(
      () =>
        withTimeout(
          httpsJson(`https://127.0.0.1:${port}/abrupt-close`, {
            method: 'GET',
            caPath: fixture.cert,
          }),
          1500
        ),
      /truncated|hang up|ECONNRESET|aborted|closed/i
    );
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }

  // 5b. Already-ended (including auto-destroyed) completed streams settle immediately instead of hanging or falsely rejecting,
  //     unless a non-zero Content-Length was declared on a non-bodyless response.
  for (const destroyed of [false, true]) {
    const alreadyEnded = new EventEmitter();
    alreadyEnded.headers = {};
    alreadyEnded.destroyed = destroyed;
    alreadyEnded.readableAborted = false;
    alreadyEnded.readableEnded = true;
    alreadyEnded.complete = true;
    alreadyEnded.destroy = () => {
      alreadyEnded.destroyed = true;
    };
    const body = await withTimeout(readLimitedBody(alreadyEnded, 1024), 500);
    assert.deepEqual(body, new Uint8Array());
  }
  const alreadyEndedDeclared = new EventEmitter();
  alreadyEndedDeclared.headers = { 'content-length': '500' };
  alreadyEndedDeclared.statusCode = 200;
  alreadyEndedDeclared.destroyed = false;
  alreadyEndedDeclared.readableAborted = false;
  alreadyEndedDeclared.readableEnded = true;
  alreadyEndedDeclared.complete = true;
  alreadyEndedDeclared.destroy = () => {
    alreadyEndedDeclared.destroyed = true;
  };
  await assert.rejects(
    () => withTimeout(readLimitedBody(alreadyEndedDeclared, 1024), 500),
    /truncated/
  );

  // 5b-ii. Stream emitting fewer bytes than declared Content-Length on 'end' must reject as truncated,
  //        and settled streams must detach data/end/aborted/close listeners.
  const shortBodyStream = new EventEmitter();
  shortBodyStream.headers = { 'content-length': '50' };
  shortBodyStream.statusCode = 200;
  shortBodyStream.destroyed = false;
  shortBodyStream.readableAborted = false;
  shortBodyStream.complete = true;
  shortBodyStream.destroy = () => {
    shortBodyStream.destroyed = true;
  };
  const shortBodyPromise = readLimitedBody(shortBodyStream, 1024);
  shortBodyStream.emit('data', Buffer.alloc(10, 0x61));
  shortBodyStream.emit('end');
  await assert.rejects(() => withTimeout(shortBodyPromise, 500), /truncated/);
  for (const eventName of ['data', 'end', 'aborted', 'close', 'error']) {
    assert.equal(shortBodyStream.listenerCount(eventName), 0);
  }

  const exactBodyStream = new EventEmitter();
  exactBodyStream.headers = { 'content-length': '8' };
  exactBodyStream.statusCode = 200;
  exactBodyStream.destroyed = false;
  exactBodyStream.readableAborted = false;
  exactBodyStream.complete = true;
  exactBodyStream.destroy = () => {
    exactBodyStream.destroyed = true;
  };
  const exactBodyPromise = readLimitedBody(exactBodyStream, 1024);
  exactBodyStream.emit('data', Buffer.from('12345678'));
  exactBodyStream.emit('end');
  assert.deepEqual(
    await withTimeout(exactBodyPromise, 500),
    new Uint8Array(Buffer.from('12345678'))
  );
  for (const eventName of ['data', 'end', 'aborted', 'close', 'error']) {
    assert.equal(exactBodyStream.listenerCount(eventName), 0);
  }

  // 5c. Bodyless HEAD / 304 responses with Content-Length > limit must succeed cleanly per RFC 9110.
  for (const spec of [
    { statusCode: 200, req: { method: 'HEAD' } },
    { statusCode: 304, req: { method: 'GET' } },
  ]) {
    const bodylessStream = new EventEmitter();
    bodylessStream.headers = { 'content-length': '999999999' };
    bodylessStream.statusCode = spec.statusCode;
    bodylessStream.req = spec.req;
    bodylessStream.destroyed = false;
    bodylessStream.readableAborted = false;
    bodylessStream.complete = true;
    bodylessStream.destroy = () => {
      bodylessStream.destroyed = true;
    };
    const bodylessPromise = readLimitedBody(bodylessStream, 1024);
    bodylessStream.emit('end');
    const bodylessBytes = await withTimeout(bodylessPromise, 500);
    assert.deepEqual(bodylessBytes, new Uint8Array());
  }

  // 5d. Upfront Content-Length rejection destroying the response must not trigger an unhandled 'error' event.
  let uncaughtOnDestroy = false;
  const errorOnDestroy = new EventEmitter();
  errorOnDestroy.headers = { 'content-length': '2048' };
  errorOnDestroy.destroyed = false;
  errorOnDestroy.readableAborted = false;
  errorOnDestroy.destroy = () => {
    errorOnDestroy.destroyed = true;
    try {
      errorOnDestroy.emit('error', new Error('ECONNRESET_ON_DESTROY'));
    } catch {
      uncaughtOnDestroy = true;
    }
  };
  await assert.rejects(
    () => readLimitedBody(errorOnDestroy, 1024),
    /size limit/
  );
  assert.equal(uncaughtOnDestroy, false);

  // 6. httpsJson rejects malformed URLs, non-HTTPS URLs, embedded credentials, and control characters consistently.
  for (const badUrl of [
    'not-a-url',
    'https://[invalid',
    'http://127.0.0.1:9/v1/offers',
    'https://user:pass@127.0.0.1:9/v1/offers',
    'https://127.0.0.1:9/v1/offers\r\n',
  ]) {
    await assert.rejects(
      () => httpsJson(badUrl, { method: 'GET' }),
      /V5 exchange url must be https\./
    );
  }

  // 7. headerValue ignores Object.prototype properties.
  assert.equal(headerValue({}, 'constructor'), undefined);
  assert.equal(headerValue({}, 'toString'), undefined);
  assert.equal(headerValue({}, '__proto__'), undefined);
  assert.equal(
    headerValue({ 'x-custom': ['alpha', 'beta'] }, 'X-Custom'),
    'alpha'
  );
});

test('relay returns clean 413 oversized without ECONNRESET on declared and chunked oversized uploads, handles truncated uploads, and tolerates BOM in relay config', async () => {
  const dir = path.join(fixture.root, 'relay-oversized');
  mkdirSync(dir, { recursive: true });
  const relayStore = path.join(dir, 'relay-store');
  const relayConfig = writeRelayConfig(dir, relayStore, {
    senders: ['agent-a-1'],
    maxBytes: 4096,
  });
  const relay = await startExchangeRelay(relayConfig, { now: () => NOW });

  try {
    // 1. Declared oversized Content-Length on PUT /v1/blobs/:sha returns 413 cleanly via httpsJson.
    const bigBlob = new Uint8Array(512 * 1024).fill(0x41);
    const bigSha = 'a'.repeat(64);
    const declaredBlobRes = await withTimeout(
      httpsJson(`${relay.url}/v1/blobs/${bigSha}`, {
        method: 'PUT',
        body: bigBlob,
        headers: { 'content-type': 'application/octet-stream' },
        caPath: fixture.cert,
      }),
      3000
    );
    assert.equal(declaredBlobRes.status, 413);
    assert.equal(parseErrorCode(declaredBlobRes.body), 'oversized');
    assert.equal(declaredBlobRes.headers.connection, 'close');

    // 2. Declared oversized Content-Length on POST /v1/offers fails fast with 413 before full body is sent.
    const declaredOfferRes = await withTimeout(
      sendRawHeadersAndPartialBody(
        `${relay.url}/v1/offers`,
        {
          method: 'POST',
          ca: readFileSync(fixture.cert),
          headers: {
            'content-type': 'application/cbor',
            'content-length': String(
              KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1 + 4096
            ),
          },
        },
        Buffer.alloc(32, 0x42)
      ),
      3000
    );
    assert.equal(declaredOfferRes.status, 413);
    assert.equal(parseErrorCode(declaredOfferRes.body), 'oversized');

    // 3. Chunked streaming upload exceeding config.maxBytes receives clean 413 (not ECONNRESET).
    const chunkedRes = await withTimeout(
      sendChunkedOversized(
        `${relay.url}/v1/blobs/${'b'.repeat(64)}`,
        readFileSync(fixture.cert),
        16,
        16 * 1024
      ),
      3000
    );
    assert.equal(chunkedRes.status, 413);
    assert.equal(parseErrorCode(chunkedRes.body), 'oversized');

    // 4. Abruptly truncated client PUT does not crash relay or leave files behind.
    const target = new URL(`${relay.url}/v1/blobs/${'c'.repeat(64)}`);
    await new Promise((resolve) => {
      const req = httpsRequest({
        protocol: target.protocol,
        hostname: target.hostname,
        port: target.port,
        path: target.pathname,
        method: 'PUT',
        headers: {
          'content-type': 'application/octet-stream',
          'content-length': '2048',
        },
        ca: readFileSync(fixture.cert),
        agent: false,
      });
      req.on('error', () => resolve());
      req.on('close', () => resolve());
      req.write(Buffer.alloc(128, 0x43), () => {
        req.destroy();
      });
    });

    // 4b. Unconsumed incomplete request body on a 404 error must send Connection: close to prevent keep-alive desync.
    const relayPort = Number(new URL(relay.url).port);
    const desyncHeaders = await withTimeout(
      new Promise((resolve, reject) => {
        const sock = tlsConnect(
          {
            host: '127.0.0.1',
            port: relayPort,
            ca: readFileSync(fixture.cert),
            servername: 'localhost',
          },
          () => {
            sock.write(
              `POST /v1/unknown HTTP/1.1\r\n` +
                `Host: 127.0.0.1:${relayPort}\r\n` +
                `Content-Length: 65536\r\n` +
                `Connection: keep-alive\r\n\r\n` +
                'partial-unconsumed-body'
            );
          }
        );
        let received = '';
        sock.on('data', (chunk) => {
          received += chunk.toString('utf8');
        });
        sock.on('end', () => resolve(received));
        sock.on('close', () => resolve(received));
        sock.on('error', reject);
      }),
      2000
    );
    assert.match(desyncHeaders, /^HTTP\/1\.1 404 /);
    assert.match(desyncHeaders.toLowerCase(), /\r\nconnection:\s*close\r\n/);

    // Relay stays healthy and clean after abrupt client disconnect.
    const probe = await httpsJson(
      `${relay.url}/v1/offers/sha256-${'0'.repeat(64)}`,
      { method: 'GET', caPath: fixture.cert }
    );
    assert.equal(probe.status, 404);
    assert.equal(existsSync(path.join(relayStore, 'blobs')), false);
  } finally {
    await relay.close();
  }

  // 5. loadRelayConfig tolerates UTF-8 BOM.
  const bomConfigFile = path.join(dir, 'relay-bom.json');
  writeFileSync(
    bomConfigFile,
    `\uFEFF${JSON.stringify({
      listen: '127.0.0.1:0',
      tls: { cert: fixture.cert, key: fixture.key },
      store: relayStore,
      maxBytes: 4096,
      retentionMs: 60_000,
      senders: ['agent-a-1'],
    })}`
  );
  assert.equal(loadRelayConfig(bomConfigFile).maxBytes, 4096);
});

test('relay rejects malformed Range headers (duplicates, multi-range, non-safe integers) with 416 and rejects non-base64url knolo-decision headers with 400', async () => {
  const dir = path.join(fixture.root, 'relay-headers');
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
  const relayStore = path.join(dir, 'relay-store');
  const relayConfig = writeRelayConfig(dir, relayStore, {
    senders: ['agent-a-1'],
  });
  const relay = await startExchangeRelay(relayConfig, { now: () => NOW });

  try {
    const bytes = imageBytes('relay-header-validation');
    const imagePath = path.join(dir, 'image.knolo');
    writeFileSync(imagePath, bytes);
    const described = describeKnowledgeExchangeArtifactV1(bytes);
    const published = await publishExchangeOffer(senderConfig, {
      imagePath,
      to: 'agent-b',
      now: NOW,
      ttlMs: 30_000,
      via: relay.url,
    });
    const offer = decodeKnowledgeExchangeOfferV1(
      new Uint8Array(
        readFileSync(
          path.join(relayStore, 'offers', `${published.offerId}.cbor`)
        )
      )
    );
    const recipientIdentity = await loadExchangeIdentity(recipientConfig);
    const decisionBytes = await signDecision(
      offer,
      recipientIdentity.privateKey,
      'agent-b-1',
      NOW,
      NOW + 10_000,
      2
    );
    const validDecisionHeader =
      Buffer.from(decisionBytes).toString('base64url');
    const ca = readFileSync(fixture.cert);

    // 1. Non-base64url garbage and RFC 4648 non-canonical trailing padding bits must fail closed with 400 malformed.
    let canonicalWithPaddingBits = validDecisionHeader;
    if (canonicalWithPaddingBits.length % 4 === 0) {
      for (const keyId of ['agent-b-12', 'agent-b-123']) {
        const altDecision = await signDecision(
          offer,
          recipientIdentity.privateKey,
          keyId,
          NOW,
          NOW + 10_000,
          3
        );
        const encoded = Buffer.from(altDecision).toString('base64url');
        if (encoded.length % 4 === 2 || encoded.length % 4 === 3) {
          canonicalWithPaddingBits = encoded;
          break;
        }
      }
    }
    const base64urlAlphabet =
      'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    const lastCharIndex = base64urlAlphabet.indexOf(
      canonicalWithPaddingBits[canonicalWithPaddingBits.length - 1]
    );
    assert.notEqual(canonicalWithPaddingBits.length % 4, 0);
    const nonCanonicalPaddingDecision =
      canonicalWithPaddingBits.slice(0, -1) +
      base64urlAlphabet[lastCharIndex ^ 1];

    for (const badDecision of [
      `${validDecisionHeader}!!!`,
      `${validDecisionHeader}==`,
      `${validDecisionHeader.slice(0, 8)} ${validDecisionHeader.slice(8)}`,
      'a',
      nonCanonicalPaddingDecision,
    ]) {
      const res = await httpsGet(`${relay.url}/v1/blobs/${described.sha256}`, {
        ca,
        headers: { 'knolo-decision': badDecision },
      });
      assert.equal(
        res.status,
        400,
        `expected 400 for malformed base64url knolo-decision: ${badDecision.slice(-8)}`
      );
      assert.equal(parseErrorCode(res.body), 'malformed');
    }

    // 2. Malformed / duplicate / out-of-bounds / non-safe-integer Range headers must return 416 range with RFC 9110 Content-Range.
    for (const badRange of [
      'bytes=9007199254740993-9007199254740994',
      'bytes=0-9007199254740993',
      'bytes=0-1, 2-3',
      ['bytes=0-1', 'bytes=2-3'],
      'bytes=5-2',
      `bytes=${bytes.length}-${bytes.length + 10}`,
    ]) {
      const res = await httpsGet(`${relay.url}/v1/blobs/${described.sha256}`, {
        ca,
        headers: {
          'knolo-decision': validDecisionHeader,
          range: badRange,
        },
      });
      assert.equal(res.status, 416);
      assert.equal(parseErrorCode(res.body), 'range');
      assert.equal(res.headers['content-range'], `bytes */${bytes.length}`);
    }

    // 3. Valid single byte range still succeeds with 206 Partial Content.
    const partial = await httpsGet(
      `${relay.url}/v1/blobs/${described.sha256}`,
      {
        ca,
        headers: {
          'knolo-decision': validDecisionHeader,
          range: 'bytes=0-7',
        },
      }
    );
    assert.equal(partial.status, 206);
    assert.equal(partial.headers['content-range'], `bytes 0-7/${bytes.length}`);
    assert.deepEqual(partial.body, Buffer.from(bytes.subarray(0, 8)));
  } finally {
    await relay.close();
  }
});

test('relay serializes concurrent conflicting offer and decision writes to preserve immutability', async () => {
  const dir = path.join(fixture.root, 'relay-immutability-races');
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
  const relayStore = path.join(dir, 'relay-store');
  const relayConfig = writeRelayConfig(dir, relayStore, {
    senders: ['agent-a-1'],
  });
  const relay = await startExchangeRelay(relayConfig, { now: () => NOW });

  try {
    const senderIdentity = await loadExchangeIdentity(senderConfig);
    const recipientIdentity = await loadExchangeIdentity(recipientConfig);
    const bytes = imageBytes('immutability-race-payload');
    const described = describeKnowledgeExchangeArtifactV1(bytes);

    // Upload blob once.
    const put = await httpsJson(`${relay.url}/v1/blobs/${described.sha256}`, {
      method: 'PUT',
      body: bytes,
      headers: { 'content-type': 'application/octet-stream' },
      caPath: fixture.cert,
    });
    assert.equal(put.status, 201);

    // 1. Race 8 rounds of conflicting offers with identical offerId (valid vs poisoned signature).
    let winningOffer;
    for (let round = 0; round < 8; round += 1) {
      const validOffer = await signKnowledgeExchangeOfferWithEd25519(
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
          nonce: new Uint8Array(16).fill(30 + round),
          issuedAt: NOW,
          expiresAt: NOW + 30_000,
        }),
        senderIdentity.privateKey,
        globalThis.crypto
      );
      const validWire = encodeKnowledgeExchangeOfferV1(validOffer);
      const poisonedWire = encodeKnowledgeExchangeOfferV1({
        ...validOffer,
        signature: new Uint8Array(64).fill(0x5a),
      });

      const [resA, resB] = await Promise.all([
        httpsJson(`${relay.url}/v1/offers`, {
          method: 'POST',
          body: validWire,
          headers: { 'content-type': 'application/cbor' },
          caPath: fixture.cert,
        }),
        httpsJson(`${relay.url}/v1/offers`, {
          method: 'POST',
          body: poisonedWire,
          headers: { 'content-type': 'application/cbor' },
          caPath: fixture.cert,
        }),
      ]);

      const statuses = [resA.status, resB.status].sort((a, b) => a - b);
      assert.deepEqual(
        statuses,
        [201, 409],
        `round ${round}: expected one 201 and one 409, got ${resA.status}/${resB.status}`
      );
      const conflictRes = resA.status === 409 ? resA : resB;
      assert.equal(parseErrorCode(conflictRes.body), 'offer-mismatch');
      const winnerWire = resA.status === 201 ? validWire : poisonedWire;
      const onDisk = readFileSync(
        path.join(relayStore, 'offers', `${validOffer.offerId}.cbor`)
      );
      assert.deepEqual(onDisk, Buffer.from(winnerWire));
      if (round === 0) winningOffer = validOffer;
    }

    // 2. Sequential & concurrent decision immutability: conflicting bytes with same decisionId must return 409.
    const signedDecision = await signKnowledgeExchangeDecisionWithEd25519(
      createKnowledgeExchangeDecisionV1({
        offer: winningOffer,
        decision: 'accept',
        algorithm: 'Ed25519',
        keyId: 'agent-b-1',
        keyringRoot: KEYRING_ROOT,
        nonce: new Uint8Array(16).fill(77),
        issuedAt: NOW,
        expiresAt: NOW + 10_000,
      }),
      recipientIdentity.privateKey,
      globalThis.crypto
    );
    const decisionWire = encodeKnowledgeExchangeDecisionV1(signedDecision);
    const poisonedDecisionWire = encodeKnowledgeExchangeDecisionV1({
      ...signedDecision,
      signature: new Uint8Array(64).fill(0x99),
    });

    const firstPost = await httpsJson(
      `${relay.url}/v1/offers/${winningOffer.offerId}/decision`,
      {
        method: 'POST',
        body: decisionWire,
        headers: { 'content-type': 'application/cbor' },
        caPath: fixture.cert,
      }
    );
    assert.equal(firstPost.status, 200);

    const idempotentPost = await httpsJson(
      `${relay.url}/v1/offers/${winningOffer.offerId}/decision`,
      {
        method: 'POST',
        body: decisionWire,
        headers: { 'content-type': 'application/cbor' },
        caPath: fixture.cert,
      }
    );
    assert.equal(idempotentPost.status, 200);

    const poisonedPost = await httpsJson(
      `${relay.url}/v1/offers/${winningOffer.offerId}/decision`,
      {
        method: 'POST',
        body: poisonedDecisionWire,
        headers: { 'content-type': 'application/cbor' },
        caPath: fixture.cert,
      }
    );
    assert.equal(poisonedPost.status, 409);
    assert.equal(parseErrorCode(poisonedPost.body), 'decision-mismatch');
    assert.deepEqual(
      readFileSync(
        path.join(relayStore, 'decisions', `${signedDecision.decisionId}.cbor`)
      ),
      Buffer.from(decisionWire)
    );

    // Concurrent race on fresh decisionId.
    const raceDecision = await signKnowledgeExchangeDecisionWithEd25519(
      createKnowledgeExchangeDecisionV1({
        offer: winningOffer,
        decision: 'accept',
        algorithm: 'Ed25519',
        keyId: 'agent-b-1',
        keyringRoot: KEYRING_ROOT,
        nonce: new Uint8Array(16).fill(78),
        issuedAt: NOW,
        expiresAt: NOW + 10_000,
      }),
      recipientIdentity.privateKey,
      globalThis.crypto
    );
    const raceWireA = encodeKnowledgeExchangeDecisionV1(raceDecision);
    const raceWireB = encodeKnowledgeExchangeDecisionV1({
      ...raceDecision,
      signature: new Uint8Array(64).fill(0x88),
    });
    const [dResA, dResB] = await Promise.all([
      httpsJson(`${relay.url}/v1/offers/${winningOffer.offerId}/decision`, {
        method: 'POST',
        body: raceWireA,
        headers: { 'content-type': 'application/cbor' },
        caPath: fixture.cert,
      }),
      httpsJson(`${relay.url}/v1/offers/${winningOffer.offerId}/decision`, {
        method: 'POST',
        body: raceWireB,
        headers: { 'content-type': 'application/cbor' },
        caPath: fixture.cert,
      }),
    ]);
    assert.deepEqual(
      [dResA.status, dResB.status].sort((a, b) => a - b),
      [200, 409]
    );
    assert.equal(
      parseErrorCode((dResA.status === 409 ? dResA : dResB).body),
      'decision-mismatch'
    );
    const raceWinnerWire = dResA.status === 200 ? raceWireA : raceWireB;
    assert.deepEqual(
      readFileSync(
        path.join(relayStore, 'decisions', `${raceDecision.decisionId}.cbor`)
      ),
      Buffer.from(raceWinnerWire)
    );
  } finally {
    await relay.close();
  }
});

test('sweepRelay preserves freshly pending blobs when expired offers drop and sweeps expired or corrupt decisions', async () => {
  const dir = path.join(fixture.root, 'relay-sweep-hardening');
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
  const relayStore = path.join(dir, 'relay-store');
  const relayConfig = writeRelayConfig(dir, relayStore, {
    senders: ['agent-a-1'],
    retentionMs: 1_000,
  });
  let currentNow = NOW;
  const relay = await startExchangeRelay(relayConfig, {
    now: () => currentNow,
  });

  try {
    const bytes = imageBytes('sweep-pending-and-decisions');
    const imagePath = path.join(dir, 'image.knolo');
    writeFileSync(imagePath, bytes);
    const described = describeKnowledgeExchangeArtifactV1(bytes);
    const published = await publishExchangeOffer(senderConfig, {
      imagePath,
      to: 'agent-b',
      now: NOW,
      ttlMs: 10_000,
      via: relay.url,
    });
    const offer = decodeKnowledgeExchangeOfferV1(
      new Uint8Array(
        readFileSync(
          path.join(relayStore, 'offers', `${published.offerId}.cbor`)
        )
      )
    );
    const recipientIdentity = await loadExchangeIdentity(recipientConfig);
    const shortDecisionBytes = await signDecision(
      offer,
      recipientIdentity.privateKey,
      'agent-b-1',
      NOW,
      NOW + 5_000,
      91
    );
    const longDecisionBytes = await signDecision(
      offer,
      recipientIdentity.privateKey,
      'agent-b-1',
      NOW,
      NOW + 10_000,
      92
    );
    const postShort = await httpsJson(
      `${relay.url}/v1/offers/${published.offerId}/decision`,
      {
        method: 'POST',
        body: shortDecisionBytes,
        headers: { 'content-type': 'application/cbor' },
        caPath: fixture.cert,
      }
    );
    assert.equal(postShort.status, 200);
    const shortDecisionId = JSON.parse(
      Buffer.from(postShort.body).toString('utf8')
    ).decisionId;

    const postLong = await httpsJson(
      `${relay.url}/v1/offers/${published.offerId}/decision`,
      {
        method: 'POST',
        body: longDecisionBytes,
        headers: { 'content-type': 'application/cbor' },
        caPath: fixture.cert,
      }
    );
    assert.equal(postLong.status, 200);
    const longDecisionId = JSON.parse(
      Buffer.from(postLong.body).toString('utf8')
    ).decisionId;

    const corruptDecisionPath = path.join(
      relayStore,
      'decisions',
      `sha256-${'f'.repeat(64)}.cbor`
    );
    writeFileSync(corruptDecisionPath, Buffer.from([0xff, 0x00, 0x01]));

    const shortDecisionFile = path.join(
      relayStore,
      'decisions',
      `${shortDecisionId}.cbor`
    );
    const longDecisionFile = path.join(
      relayStore,
      'decisions',
      `${longDecisionId}.cbor`
    );
    const offerFile = path.join(
      relayStore,
      'offers',
      `${published.offerId}.cbor`
    );
    const blobFile = path.join(
      relayStore,
      'blobs',
      `${described.sha256}.knolo`
    );

    // At NOW + 6_000 (= shortDecision.expiresAt + retentionMs):
    // shortDecision and corrupt decision must be swept; longDecision, offer, and blob must stay.
    currentNow = NOW + 6_000;
    await sweepRelay(relayConfig, currentNow);
    assert.equal(existsSync(shortDecisionFile), false);
    assert.equal(existsSync(corruptDecisionPath), false);
    assert.equal(existsSync(longDecisionFile), true);
    assert.equal(existsSync(offerFile), true);
    assert.equal(existsSync(blobFile), true);

    // At NOW + 11_000 (= offer.expiresAt + retentionMs), simulate a fresh PUT /v1/blobs
    // that marked sha256 pending within UPLOAD_GRACE_MS right before Offer 2 is posted.
    // Offer 1 and longDecision must be swept, but blob MUST survive because it is pending.
    currentNow = NOW + 11_000;
    const pending = new Map([[described.sha256, NOW + 10_500]]);
    await sweepRelay(relayConfig, currentNow, pending);
    assert.equal(existsSync(offerFile), false);
    assert.equal(existsSync(longDecisionFile), false);
    assert.equal(existsSync(blobFile), true);
  } finally {
    await relay.close();
  }

  // Concurrent PUT /v1/blobs + GET sweep with retentionMs: 0 and clock ahead of wall-clock mtime
  // must keep the uploaded blob intact because pending is recorded before writing to disk.
  const zeroDir = path.join(dir, 'zero-retention');
  mkdirSync(zeroDir, { recursive: true });
  const zeroStore = path.join(zeroDir, 'relay-store');
  const zeroConfig = writeRelayConfig(zeroDir, zeroStore, {
    senders: ['agent-a-1'],
    retentionMs: 0,
  });
  const futureClock = Date.now() + 120_000;
  const zeroRelay = await startExchangeRelay(zeroConfig, {
    now: () => futureClock,
  });
  try {
    for (let i = 0; i < 6; i += 1) {
      const payload = imageBytes(`zero-retention-race-${i}`);
      const sha = describeKnowledgeExchangeArtifactV1(payload).sha256;
      const [putRes] = await Promise.all([
        httpsJson(`${zeroRelay.url}/v1/blobs/${sha}`, {
          method: 'PUT',
          body: payload,
          headers: { 'content-type': 'application/octet-stream' },
          caPath: fixture.cert,
        }),
        httpsJson(`${zeroRelay.url}/v1/offers/sha256-${'0'.repeat(64)}`, {
          method: 'GET',
          caPath: fixture.cert,
        }),
        httpsJson(`${zeroRelay.url}/v1/offers/sha256-${'1'.repeat(64)}`, {
          method: 'GET',
          caPath: fixture.cert,
        }),
      ]);
      assert.equal(putRes.status, 201);
      assert.equal(
        existsSync(path.join(zeroStore, 'blobs', `${sha}.knolo`)),
        true
      );
    }
  } finally {
    await zeroRelay.close();
  }
});

test('relay serializes sweeps against concurrent blob/offer writes and concurrent sweeps without deleting live blobs or returning EPERM 400s', async () => {
  const dir = path.join(fixture.root, 'relay-sweep-serialization');
  mkdirSync(dir, { recursive: true });
  const senderConfig = writeHostConfig(dir, 'sender', {
    principal: 'agent-a',
    peerName: 'agent-b',
    peerUrl: 'https://127.0.0.1:9',
    store: path.join(dir, 'sender-store'),
    senders: ['agent-b'],
  });
  const senderIdentity = await loadExchangeIdentity(senderConfig);

  // 1. Concurrent GET + PUT burst against a store with many corrupt offers & decisions must not fail with 400/EPERM.
  const burstStore = path.join(dir, 'burst-store');
  const burstOfferDir = path.join(burstStore, 'offers');
  const burstDecDir = path.join(burstStore, 'decisions');
  mkdirSync(burstOfferDir, { recursive: true });
  mkdirSync(burstDecDir, { recursive: true });
  for (let i = 0; i < 200; i += 1) {
    writeFileSync(
      path.join(burstOfferDir, `sha256-${String(i).padStart(64, '0')}.cbor`),
      Buffer.from([0xff, 0x00])
    );
    writeFileSync(
      path.join(burstDecDir, `sha256-${String(i).padStart(64, '0')}.cbor`),
      Buffer.from([0xff, 0x00])
    );
  }
  const baseNow = Date.now() + 120_000;
  const burstConfig = writeRelayConfig(dir, burstStore, {
    senders: ['agent-a-1'],
    retentionMs: 0,
  });
  const burstRelay = await startExchangeRelay(burstConfig, {
    now: () => baseNow,
  });
  try {
    const payload = imageBytes('concurrent-sweep-burst');
    const sha = describeKnowledgeExchangeArtifactV1(payload).sha256;
    const responses = await Promise.all([
      httpsJson(`${burstRelay.url}/v1/offers/sha256-${'0'.repeat(64)}`, {
        method: 'GET',
        caPath: fixture.cert,
      }),
      httpsJson(`${burstRelay.url}/v1/offers/sha256-${'1'.repeat(64)}`, {
        method: 'GET',
        caPath: fixture.cert,
      }),
      httpsJson(`${burstRelay.url}/v1/offers/sha256-${'2'.repeat(64)}`, {
        method: 'GET',
        caPath: fixture.cert,
      }),
      httpsJson(`${burstRelay.url}/v1/blobs/${sha}`, {
        method: 'PUT',
        body: payload,
        headers: { 'content-type': 'application/octet-stream' },
        caPath: fixture.cert,
      }),
      httpsJson(`${burstRelay.url}/v1/blobs/${sha}`, {
        method: 'PUT',
        body: payload,
        headers: { 'content-type': 'application/octet-stream' },
        caPath: fixture.cert,
      }),
    ]);
    assert.deepEqual(
      responses.map((res) => res.status),
      [404, 404, 404, 201, 201]
    );
  } finally {
    await burstRelay.close();
  }

  // 2. A slow in-flight sweep must never delete a blob that was concurrently uploaded and committed to an active offer.
  const raceStore = path.join(dir, 'live-blob-race-store');
  const raceDecDir = path.join(raceStore, 'decisions');
  const raceConfig = writeRelayConfig(dir, raceStore, {
    senders: ['agent-a-1'],
    retentionMs: 0,
  });
  const raceRelay = await startExchangeRelay(raceConfig, {
    now: () => baseNow,
  });
  try {
    for (let round = 0; round < 6; round += 1) {
      mkdirSync(raceDecDir, { recursive: true });
      for (let i = 0; i < 300; i += 1) {
        writeFileSync(
          path.join(
            raceDecDir,
            `sha256-${String(round * 10_000 + i).padStart(64, '0')}.cbor`
          ),
          Buffer.from([0xff, 0x00])
        );
      }
      const bytes = imageBytes(`live-offer-sweep-race-${round}`);
      const described = describeKnowledgeExchangeArtifactV1(bytes);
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
          nonce: new Uint8Array(16).fill(140 + round),
          issuedAt: baseNow,
          expiresAt: baseNow + 600_000,
        }),
        senderIdentity.privateKey,
        globalThis.crypto
      );
      const offerWire = encodeKnowledgeExchangeOfferV1(offer);

      const slowSweep = httpsJson(
        `${raceRelay.url}/v1/offers/sha256-${'0'.repeat(64)}`,
        { method: 'GET', caPath: fixture.cert }
      );
      const waitDeadline = Date.now() + 5_000;
      while (
        readdirSync(raceDecDir).length === 300 &&
        Date.now() < waitDeadline
      ) {
        await new Promise((resolve) => setTimeout(resolve, 1));
      }
      for (const fileName of readdirSync(raceDecDir)) {
        try {
          rmSync(path.join(raceDecDir, fileName), { force: true });
        } catch {
          // Ignore transient Windows handle contention with the active sweep.
        }
      }
      const putRes = await httpsJson(
        `${raceRelay.url}/v1/blobs/${described.sha256}`,
        {
          method: 'PUT',
          body: bytes,
          headers: { 'content-type': 'application/octet-stream' },
          caPath: fixture.cert,
        }
      );
      assert.equal(putRes.status, 201);
      const postRes = await httpsJson(`${raceRelay.url}/v1/offers`, {
        method: 'POST',
        body: offerWire,
        headers: { 'content-type': 'application/cbor' },
        caPath: fixture.cert,
      });
      assert.equal(postRes.status, 201);
      await slowSweep;

      assert.equal(
        existsSync(path.join(raceStore, 'offers', `${offer.offerId}.cbor`)),
        true,
        `round ${round}: offer file must stay intact`
      );
      assert.equal(
        existsSync(path.join(raceStore, 'blobs', `${described.sha256}.knolo`)),
        true,
        `round ${round}: live offered blob must not be deleted by a concurrent sweep`
      );
    }
  } finally {
    await raceRelay.close();
  }
});

test('sweepRelay preserves live blobs when an offer entry is unreadable and never deletes unreadable offer or decision entries', async () => {
  const dir = path.join(fixture.root, 'relay-unreadable-sweep');
  mkdirSync(dir, { recursive: true });
  const senderConfig = writeHostConfig(dir, 'sender', {
    principal: 'agent-a',
    peerName: 'agent-b',
    peerUrl: 'https://127.0.0.1:9',
    store: path.join(dir, 'sender-store'),
    senders: ['agent-b'],
  });
  const relayStore = path.join(dir, 'relay-store');
  const relayConfig = writeRelayConfig(dir, relayStore, {
    senders: ['agent-a-1'],
    retentionMs: 0,
  });
  const relay = await startExchangeRelay(relayConfig, { now: () => NOW });
  let published;
  let described;
  try {
    const bytes = imageBytes('unreadable-offer-blob-survival');
    const imagePath = path.join(dir, 'image.knolo');
    writeFileSync(imagePath, bytes);
    described = describeKnowledgeExchangeArtifactV1(bytes);
    published = await publishExchangeOffer(senderConfig, {
      imagePath,
      to: 'agent-b',
      now: NOW,
      ttlMs: 10_000,
      via: relay.url,
    });
  } finally {
    await relay.close();
  }

  const offersDir = path.join(relayStore, 'offers');
  const decisionsDir = path.join(relayStore, 'decisions');
  const blobFile = path.join(relayStore, 'blobs', `${described.sha256}.knolo`);
  const expiredOfferFile = path.join(offersDir, `${published.offerId}.cbor`);
  // Cross-platform unreadable .cbor entries (directories trigger EISDIR/EPERM on readFile on Linux, macOS, and Windows).
  const unreadableOfferEntry = path.join(
    offersDir,
    `sha256-${'e'.repeat(64)}.cbor`
  );
  const unreadableDecisionEntry = path.join(
    decisionsDir,
    `sha256-${'d'.repeat(64)}.cbor`
  );
  mkdirSync(unreadableOfferEntry, { recursive: true });
  mkdirSync(unreadableDecisionEntry, { recursive: true });

  // On non-root POSIX, also validate chmod 0o000 (EACCES) on an actual offer file.
  const canTestChmod =
    process.platform !== 'win32' &&
    typeof process.getuid === 'function' &&
    process.getuid() !== 0;
  const chmodOfferFile = path.join(offersDir, `sha256-${'a'.repeat(64)}.cbor`);
  if (canTestChmod) {
    writeFileSync(chmodOfferFile, readFileSync(expiredOfferFile));
    chmodSync(chmodOfferFile, 0o000);
  }

  try {
    const futureNow = Date.now() + 120_000;
    await sweepRelay(relayConfig, futureNow);
    // Expired readable offer is swept, but unreadable entries AND the live blob MUST survive.
    assert.equal(existsSync(expiredOfferFile), false);
    assert.equal(existsSync(unreadableOfferEntry), true);
    assert.equal(existsSync(unreadableDecisionEntry), true);
    if (canTestChmod) {
      assert.equal(existsSync(chmodOfferFile), true);
    }
    assert.equal(
      existsSync(blobFile),
      true,
      'sweepRelay must skip blob GC whenever any offer file could not be read'
    );

    // Once the unreadable offer entries are cleared, a subsequent sweep cleanly reclaims the unreferenced blob.
    rmSync(unreadableOfferEntry, { recursive: true, force: true });
    if (canTestChmod) {
      chmodSync(chmodOfferFile, 0o600);
      rmSync(chmodOfferFile, { force: true });
    }
    await sweepRelay(relayConfig, futureNow);
    assert.equal(existsSync(blobFile), false);
    assert.equal(existsSync(unreadableDecisionEntry), true);
  } finally {
    if (canTestChmod && existsSync(chmodOfferFile)) {
      chmodSync(chmodOfferFile, 0o600);
    }
    rmSync(unreadableOfferEntry, { recursive: true, force: true });
    rmSync(unreadableDecisionEntry, { recursive: true, force: true });
  }
});

test('relay skips sweeping on unknown 404 routes and prevents reader starvation under advancing clocks', async () => {
  const dir = path.join(fixture.root, 'relay-fairness-and-routing');
  mkdirSync(dir, { recursive: true });
  const senderConfig = writeHostConfig(dir, 'sender', {
    principal: 'agent-a',
    peerName: 'agent-b',
    peerUrl: 'https://127.0.0.1:9',
    store: path.join(dir, 'sender-store'),
    senders: ['agent-b'],
  });
  const relayStore = path.join(dir, 'relay-store');
  const relayConfig = writeRelayConfig(dir, relayStore, {
    senders: ['agent-a-1'],
    retentionMs: 60_000,
  });

  let tick = NOW;
  let nowCalls = 0;
  const relay = await startExchangeRelay(relayConfig, {
    now: () => {
      nowCalls += 1;
      tick += 1;
      return tick;
    },
  });

  try {
    const bytes = imageBytes('advancing-clock-fairness');
    const imagePath = path.join(dir, 'image.knolo');
    writeFileSync(imagePath, bytes);
    const published = await publishExchangeOffer(senderConfig, {
      imagePath,
      to: 'agent-b',
      now: NOW,
      ttlMs: 300_000,
      via: relay.url,
    });
    const expectedOfferBytes = readFileSync(
      path.join(relayStore, 'offers', `${published.offerId}.cbor`)
    );

    // 1. Unknown-route 404 flood must bypass runSweep completely (zero now() calls / zero disk I/O).
    const callsBeforeFlood = nowCalls;
    const probeResults = await withTimeout(
      Promise.all(
        Array.from({ length: 40 }, (_, index) =>
          httpsJson(`${relay.url}/v1/not-a-route-${index}`, {
            method: index % 2 === 0 ? 'GET' : 'DELETE',
            caPath: fixture.cert,
          })
        )
      ),
      3000
    );
    for (const res of probeResults) {
      assert.equal(res.status, 404);
      assert.equal(parseErrorCode(res.body), 'not_found');
    }
    assert.equal(
      nowCalls,
      callsBeforeFlood,
      'unknown routes must reject before sweeping'
    );

    // 2. Concurrent valid GETs + missing-offer GETs + 404 probes under a strictly advancing clock
    //    must coalesce sweeps cleanly without starving active offer readers.
    const decisionsDir = path.join(relayStore, 'decisions');
    mkdirSync(decisionsDir, { recursive: true });
    for (let i = 0; i < 120; i += 1) {
      writeFileSync(
        path.join(decisionsDir, `sha256-${String(i).padStart(64, '0')}.cbor`),
        Buffer.from([0xff, 0x00])
      );
    }
    const validRequests = Array.from({ length: 24 }, () =>
      httpsJson(`${relay.url}/v1/offers/${published.offerId}`, {
        method: 'GET',
        caPath: fixture.cert,
      })
    );
    const missingOfferRequests = Array.from({ length: 12 }, (_, index) =>
      httpsJson(
        `${relay.url}/v1/offers/sha256-${String(index + 1).padStart(64, '0')}`,
        {
          method: 'GET',
          caPath: fixture.cert,
        }
      )
    );
    const unknownFlood = Array.from({ length: 24 }, (_, index) =>
      httpsJson(`${relay.url}/v1/probe/${index}`, {
        method: 'GET',
        caPath: fixture.cert,
      })
    );
    const [validResponses, missingResponses, unknownResponses] =
      await withTimeout(
        Promise.all([
          Promise.all(validRequests),
          Promise.all(missingOfferRequests),
          Promise.all(unknownFlood),
        ]),
        5000
      );
    for (const res of validResponses) {
      assert.equal(res.status, 200);
      assert.deepEqual(Buffer.from(res.body), expectedOfferBytes);
    }
    for (const res of missingResponses) {
      assert.equal(res.status, 404);
    }
    for (const res of unknownResponses) {
      assert.equal(res.status, 404);
    }
  } finally {
    await relay.close();
  }
});

test('relay evaluates commit-time clock after slow request bodies and preserves pending entries on idempotent offer replay', async () => {
  const dir = path.join(fixture.root, 'relay-commit-clock');
  mkdirSync(dir, { recursive: true });
  const senderConfig = writeHostConfig(dir, 'sender', {
    principal: 'agent-a',
    peerName: 'agent-b',
    peerUrl: 'https://127.0.0.1:9',
    store: path.join(dir, 'sender-store'),
    senders: ['agent-b'],
  });
  const senderIdentity = await loadExchangeIdentity(senderConfig);
  const relayStore = path.join(dir, 'relay-store');
  const relayConfig = writeRelayConfig(dir, relayStore, {
    senders: ['agent-a-1'],
    retentionMs: 0,
  });

  let currentNow = Date.now() + 120_000;
  let onNextNow;
  const waitForNextNow = () =>
    new Promise((resolve) => {
      onNextNow = resolve;
    });
  const relay = await startExchangeRelay(relayConfig, {
    now: () => {
      const notify = onNextNow;
      onNextNow = undefined;
      if (notify) notify();
      return currentNow;
    },
  });

  try {
    // 1. Slow PUT whose clock advances past UPLOAD_GRACE_MS (30s) during readBody must record post-body commitNow
    //    so an immediate POST /v1/offers sees the blob protected by pending grace instead of swept.
    const slowBlob = imageBytes('slow-put-clock-advance');
    const slowBlobInfo = describeKnowledgeExchangeArtifactV1(slowBlob);
    const slowPutStarted = waitForNextNow();
    const slowPutRes = await withTimeout(
      sendSplitBodyRequest(
        `${relay.url}/v1/blobs/${slowBlobInfo.sha256}`,
        {
          method: 'PUT',
          ca: readFileSync(fixture.cert),
          headers: { 'content-type': 'application/octet-stream' },
        },
        slowBlob,
        slowPutStarted,
        () => {
          currentNow += 45_000;
        }
      ),
      3000
    );
    assert.equal(slowPutRes.status, 201);

    const freshOffer = await signKnowledgeExchangeOfferWithEd25519(
      createKnowledgeExchangeOfferV1({
        sender: 'agent-a',
        recipient: 'agent-b',
        artifactKind: 'knowledge-image',
        sha256: slowBlobInfo.sha256,
        stateRoot: slowBlobInfo.stateRoot,
        sizeBytes: slowBlobInfo.sizeBytes,
        algorithm: 'Ed25519',
        keyId: 'agent-a-1',
        keyringRoot: KEYRING_ROOT,
        nonce: new Uint8Array(16).fill(201),
        issuedAt: currentNow,
        expiresAt: currentNow + 10_000,
      }),
      senderIdentity.privateKey,
      globalThis.crypto
    );
    const freshOfferWire = encodeKnowledgeExchangeOfferV1(freshOffer);
    const postFresh = await httpsJson(`${relay.url}/v1/offers`, {
      method: 'POST',
      body: freshOfferWire,
      headers: { 'content-type': 'application/cbor' },
      caPath: fixture.cert,
    });
    assert.equal(
      postFresh.status,
      201,
      'blob uploaded during slow PUT must survive immediate sweep and accept offer'
    );

    // 2. Idempotent replay of an already-stored offer must NOT wipe a newer pending timestamp for the same blob.
    currentNow += 9_000;
    const refreshPut = await httpsJson(
      `${relay.url}/v1/blobs/${slowBlobInfo.sha256}`,
      {
        method: 'PUT',
        body: slowBlob,
        headers: { 'content-type': 'application/octet-stream' },
        caPath: fixture.cert,
      }
    );
    assert.equal(refreshPut.status, 201);
    const replayOffer = await httpsJson(`${relay.url}/v1/offers`, {
      method: 'POST',
      body: freshOfferWire,
      headers: { 'content-type': 'application/cbor' },
      caPath: fixture.cert,
    });
    assert.equal(replayOffer.status, 201);

    // Advance past freshOffer.expiresAt (which is now expired by 1s >= retentionMs: 0),
    // while refreshPut's pending entry is only 2s old (< 30s UPLOAD_GRACE_MS).
    currentNow += 2_000;
    await httpsJson(`${relay.url}/v1/offers/sha256-${'0'.repeat(64)}`, {
      method: 'GET',
      caPath: fixture.cert,
    });
    assert.equal(
      existsSync(path.join(relayStore, 'offers', `${freshOffer.offerId}.cbor`)),
      false
    );
    assert.equal(
      existsSync(
        path.join(relayStore, 'blobs', `${slowBlobInfo.sha256}.knolo`)
      ),
      true,
      'idempotent offer replay must not clear a newer concurrent pending upload marker'
    );

    // 3. Slow POST /v1/offers whose clock advances past offer.expiresAt during readBody must reject with 410 expired.
    const slowOfferBlob = imageBytes('slow-offer-expires-in-flight');
    const slowOfferInfo = describeKnowledgeExchangeArtifactV1(slowOfferBlob);
    const putSecond = await httpsJson(
      `${relay.url}/v1/blobs/${slowOfferInfo.sha256}`,
      {
        method: 'PUT',
        body: slowOfferBlob,
        headers: { 'content-type': 'application/octet-stream' },
        caPath: fixture.cert,
      }
    );
    assert.equal(putSecond.status, 201);

    const expiringOffer = await signKnowledgeExchangeOfferWithEd25519(
      createKnowledgeExchangeOfferV1({
        sender: 'agent-a',
        recipient: 'agent-b',
        artifactKind: 'knowledge-image',
        sha256: slowOfferInfo.sha256,
        stateRoot: slowOfferInfo.stateRoot,
        sizeBytes: slowOfferInfo.sizeBytes,
        algorithm: 'Ed25519',
        keyId: 'agent-a-1',
        keyringRoot: KEYRING_ROOT,
        nonce: new Uint8Array(16).fill(202),
        issuedAt: currentNow,
        expiresAt: currentNow + 5_000,
      }),
      senderIdentity.privateKey,
      globalThis.crypto
    );
    const expiringWire = encodeKnowledgeExchangeOfferV1(expiringOffer);
    const slowOfferStarted = waitForNextNow();
    const slowOfferRes = await withTimeout(
      sendSplitBodyRequest(
        `${relay.url}/v1/offers`,
        {
          method: 'POST',
          ca: readFileSync(fixture.cert),
          headers: { 'content-type': 'application/cbor' },
        },
        expiringWire,
        slowOfferStarted,
        () => {
          currentNow += 10_000;
        }
      ),
      3000
    );
    assert.equal(slowOfferRes.status, 410);
    assert.equal(parseErrorCode(slowOfferRes.body), 'expired');
    assert.equal(
      existsSync(
        path.join(relayStore, 'offers', `${expiringOffer.offerId}.cbor`)
      ),
      false
    );
  } finally {
    await relay.close();
  }
});

test('relay fails closed to 500 internal without path leaks on ENOTDIR/EISDIR and closes keep-alive on GET with unconsumed body', async () => {
  const dir = path.join(fixture.root, 'relay-failclosed-and-get-close');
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
  const relayStore = path.join(dir, 'relay-store');
  const relayConfig = writeRelayConfig(dir, relayStore, {
    senders: ['agent-a-1'],
  });
  const relay = await startExchangeRelay(relayConfig, { now: () => NOW });

  try {
    const bytes = imageBytes('get-unconsumed-body-close');
    const imagePath = path.join(dir, 'image.knolo');
    writeFileSync(imagePath, bytes);
    const described = describeKnowledgeExchangeArtifactV1(bytes);
    const published = await publishExchangeOffer(senderConfig, {
      imagePath,
      to: 'agent-b',
      now: NOW,
      ttlMs: 30_000,
      via: relay.url,
    });
    const offer = decodeKnowledgeExchangeOfferV1(
      new Uint8Array(
        readFileSync(
          path.join(relayStore, 'offers', `${published.offerId}.cbor`)
        )
      )
    );
    const recipientIdentity = await loadExchangeIdentity(recipientConfig);
    const decisionBytes = await signDecision(
      offer,
      recipientIdentity.privateKey,
      'agent-b-1',
      NOW,
      NOW + 10_000,
      210
    );
    const decisionHeader = Buffer.from(decisionBytes).toString('base64url');

    // 1. Successful GET /v1/offers/:id and GET /v1/blobs/:sha with unconsumed Content-Length must reply with Connection: close.
    const relayPort = Number(new URL(relay.url).port);
    const offerRaw = await withTimeout(
      sendRawTlsRequest(
        relayPort,
        readFileSync(fixture.cert),
        `GET /v1/offers/${published.offerId} HTTP/1.1\r\n` +
          `Host: 127.0.0.1:${relayPort}\r\n` +
          `Content-Length: 65536\r\n` +
          `Connection: keep-alive\r\n\r\n` +
          'partial-unconsumed-get-body'
      ),
      2000
    );
    assert.match(offerRaw, /^HTTP\/1\.1 200 /);
    assert.match(offerRaw.toLowerCase(), /\r\nconnection:\s*close\r\n/);

    const blobRaw = await withTimeout(
      sendRawTlsRequest(
        relayPort,
        readFileSync(fixture.cert),
        `GET /v1/blobs/${described.sha256} HTTP/1.1\r\n` +
          `Host: 127.0.0.1:${relayPort}\r\n` +
          `knolo-decision: ${decisionHeader}\r\n` +
          `Content-Length: 65536\r\n` +
          `Connection: keep-alive\r\n\r\n` +
          'partial-unconsumed-blob-get-body'
      ),
      2000
    );
    assert.match(blobRaw, /^HTTP\/1\.1 200 /);
    assert.match(blobRaw.toLowerCase(), /\r\nconnection:\s*close\r\n/);

    // 1b. Malformed request target URL must map ERR_INVALID_URL to 400 malformed without leaking internal details.
    const badUrlRaw = await withTimeout(
      sendRawTlsRequest(
        relayPort,
        readFileSync(fixture.cert),
        `GET //[::1 HTTP/1.1\r\n` +
          `Host: 127.0.0.1:${relayPort}\r\n` +
          `Connection: close\r\n\r\n`
      ),
      2000
    );
    assert.match(badUrlRaw, /^HTTP\/1\.1 400 /);
    assert.match(badUrlRaw, /"code":"malformed"/);

    // 2. EISDIR on GET /v1/offers/:id (offer file replaced with a directory) must fail closed to 500 internal with no OS path leak.
    const dirOfferId = `sha256-${'f'.repeat(64)}`;
    mkdirSync(path.join(relayStore, 'offers', `${dirOfferId}.cbor`), {
      recursive: true,
    });
    const eisdirRes = await httpsJson(`${relay.url}/v1/offers/${dirOfferId}`, {
      method: 'GET',
      caPath: fixture.cert,
    });
    assert.equal(eisdirRes.status, 500);
    const eisdirText = Buffer.from(eisdirRes.body).toString('utf8');
    const eisdirJson = JSON.parse(eisdirText);
    assert.equal(eisdirJson.code, 'internal');
    assert.equal(eisdirJson.error, 'V5 exchange internal error.');
    assert.equal(eisdirText.includes(relayStore), false);
    assert.equal(eisdirText.includes('EISDIR'), false);
  } finally {
    await relay.close();
  }

  // 3. ENOTDIR when store offers path is a regular file must also fail closed to 500 internal with zero OS path leakage.
  const brokenStore = path.join(dir, 'enotdir-store');
  mkdirSync(brokenStore, { recursive: true });
  writeFileSync(path.join(brokenStore, 'offers'), 'not-a-directory');
  const brokenConfig = writeRelayConfig(dir, brokenStore, {
    senders: ['agent-a-1'],
  });
  const brokenRelay = await startExchangeRelay(brokenConfig, {
    now: () => NOW,
  });
  try {
    const enotdirRes = await httpsJson(
      `${brokenRelay.url}/v1/offers/sha256-${'1'.repeat(64)}`,
      {
        method: 'GET',
        caPath: fixture.cert,
      }
    );
    assert.equal(enotdirRes.status, 500);
    const enotdirText = Buffer.from(enotdirRes.body).toString('utf8');
    const enotdirJson = JSON.parse(enotdirText);
    assert.equal(enotdirJson.code, 'internal');
    assert.equal(enotdirJson.error, 'V5 exchange internal error.');
    assert.equal(enotdirText.includes(brokenStore), false);
    assert.equal(enotdirText.includes('ENOTDIR'), false);
  } finally {
    await brokenRelay.close();
  }
});

function sendSplitBodyRequest(
  url,
  { method, ca, headers },
  body,
  waitForHandler,
  onMidBody
) {
  const target = new URL(url);
  const full = Buffer.from(body);
  const splitAt = Math.max(1, Math.floor(full.length / 2));
  return new Promise((resolve, reject) => {
    const req = httpsRequest(
      {
        protocol: target.protocol,
        hostname: target.hostname,
        port: target.port,
        path: target.pathname,
        method,
        headers: {
          ...headers,
          'content-length': String(full.length),
        },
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
        response.on('error', reject);
      }
    );
    req.on('error', reject);
    req.write(full.subarray(0, splitAt), () => {
      void waitForHandler.then(() => {
        setTimeout(() => {
          onMidBody();
          req.end(full.subarray(splitAt));
        }, 15);
      });
    });
  });
}

function sendRawTlsRequest(port, ca, rawPayload) {
  return new Promise((resolve, reject) => {
    const sock = tlsConnect(
      {
        host: '127.0.0.1',
        port,
        ca,
        servername: 'localhost',
      },
      () => {
        sock.write(rawPayload);
      }
    );
    let received = '';
    sock.on('data', (chunk) => {
      received += chunk.toString('utf8');
    });
    sock.on('end', () => resolve(received));
    sock.on('close', () => resolve(received));
    sock.on('error', reject);
  });
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timed out after ${ms}ms waiting for promise.`));
    }, ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

function sendRawHeadersAndPartialBody(url, { method, ca, headers }, partial) {
  const target = new URL(url);
  return new Promise((resolve, reject) => {
    let settled = false;
    let responded = false;
    const done = (fn, value) => {
      if (settled) return;
      settled = true;
      fn(value);
    };
    const req = httpsRequest(
      {
        protocol: target.protocol,
        hostname: target.hostname,
        port: target.port,
        path: target.pathname,
        method,
        headers,
        ca,
        ...(isIP(target.hostname) ? {} : { servername: target.hostname }),
        agent: false,
      },
      (response) => {
        responded = true;
        const chunks = [];
        response.on('data', (chunk) => chunks.push(chunk));
        response.on('end', () => {
          done(resolve, {
            status: response.statusCode,
            headers: response.headers,
            body: Buffer.concat(chunks),
          });
          req.destroy();
        });
        response.on('error', (error) => done(reject, error));
      }
    );
    req.on('error', (error) => {
      if (responded) return;
      done(reject, error);
    });
    req.write(partial);
  });
}

function sendChunkedOversized(url, ca, chunkCount, chunkBytes) {
  const target = new URL(url);
  return new Promise((resolve, reject) => {
    let settled = false;
    let responded = false;
    const done = (fn, value) => {
      if (settled) return;
      settled = true;
      fn(value);
    };
    const req = httpsRequest(
      {
        protocol: target.protocol,
        hostname: target.hostname,
        port: target.port,
        path: target.pathname,
        method: 'PUT',
        headers: {
          'content-type': 'application/octet-stream',
          'transfer-encoding': 'chunked',
        },
        ca,
        ...(isIP(target.hostname) ? {} : { servername: target.hostname }),
        agent: false,
      },
      (response) => {
        responded = true;
        const chunks = [];
        response.on('data', (chunk) => chunks.push(chunk));
        response.on('end', () => {
          done(resolve, {
            status: response.statusCode,
            headers: response.headers,
            body: Buffer.concat(chunks),
          });
        });
        response.on('error', (error) => done(reject, error));
      }
    );
    req.on('error', (error) => {
      if (responded) return;
      done(reject, error);
    });
    const chunk = Buffer.alloc(chunkBytes, 0x58);
    let sent = 0;
    const pump = () => {
      if (settled || req.destroyed || responded) return;
      if (sent >= chunkCount) {
        req.end();
        return;
      }
      sent += 1;
      req.write(chunk, () => {
        setTimeout(pump, 5);
      });
    };
    pump();
  });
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

function imageBytes(text) {
  return createKnowledgeImageV5({
    objects: [
      { kind: 'metadata', bytes: new TextEncoder().encode(text), meta: {} },
    ],
  }).bytes;
}

function writeRelayConfig(
  dir,
  store,
  { senders, maxBytes = 10_000_000, retentionMs = 60_000 }
) {
  const file = path.join(dir, 'relay.json');
  writeFileSync(
    file,
    JSON.stringify({
      listen: '127.0.0.1:0',
      tls: { cert: fixture.cert, key: fixture.key },
      store,
      maxBytes,
      retentionMs,
      senders,
    })
  );
  return loadRelayConfig(file);
}

function writeHostConfig(
  dir,
  name,
  { principal, peerName, peerUrl, store, senders }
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
  const root = mkdtempSync(
    path.join(tmpdir(), 'knolo-exchange-relay-store-http-')
  );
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
  const agents = ['agent-a', 'agent-b'];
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
