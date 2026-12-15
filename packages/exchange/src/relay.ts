import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readdir, readFile, rm, stat } from 'node:fs/promises';
import { createServer } from 'node:https';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isIP } from 'node:net';
import * as path from 'node:path';
import {
  decodeKnowledgeExchangeDecisionV1,
  decodeKnowledgeExchangeOfferV1,
  exchangeOfferRootV1,
  KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1,
  type KnowledgeExchangeDecisionV1,
  type KnowledgeExchangeOfferV1,
} from '@knolo/core';
import {
  blobPath,
  decisionPath,
  offerPath,
  readBlobFile,
  readOfferFile,
  writeBytesAtomic,
} from './store.js';

const KEY_ID = /^[\x21-\x7e]{1,256}$/;
const BASE64URL = /^[A-Za-z0-9_-]+$/;
const MAX_DECISION_HEADER_LENGTH = Math.ceil(
  (KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1 * 4) / 3
);
const UPLOAD_GRACE_MS = 30_000;
const OVERSIZED_LINGER_MS = 500;
const WIN32_RM_RETRIES = 3;
const WIN32_READ_RETRIES = 2;

export type RelayConfig = {
  configPath: string;
  listen: { host: string; port: number };
  tls: { certPath: string; keyPath: string };
  storePath: string;
  maxBytes: number;
  retentionMs: number;
  senders: string[];
};

export type RelayServer = {
  url: string;
  close: () => Promise<void>;
};

export function loadRelayConfig(configPath: string): RelayConfig {
  const absolute = path.resolve(configPath);
  const raw = JSON.parse(
    readFileSync(absolute, 'utf8').replace(/^\uFEFF/, '')
  ) as unknown;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('V5 exchange relay config must be a JSON object.');
  }
  const record = raw as Record<string, unknown>;
  const base = path.dirname(absolute);
  const tls = asRecord(own(record, 'tls'), 'tls');
  const senders = asStringArray(own(record, 'senders'), 'senders');
  if (senders.length === 0 || senders.some((sender) => !KEY_ID.test(sender))) {
    throw new Error('V5 exchange relay senders must list offer key ids.');
  }
  const listen = parseListen(asString(own(record, 'listen'), 'listen'));
  return {
    configPath: absolute,
    listen,
    tls: {
      certPath: path.resolve(base, asString(own(tls, 'cert'), 'tls.cert')),
      keyPath: path.resolve(base, asString(own(tls, 'key'), 'tls.key')),
    },
    storePath: path.resolve(base, asString(own(record, 'store'), 'store')),
    maxBytes: asNonNegative(own(record, 'maxBytes'), 'maxBytes', 1),
    retentionMs: asNonNegative(own(record, 'retentionMs'), 'retentionMs', 0),
    senders,
  };
}

export async function startExchangeRelay(
  config: RelayConfig,
  options: { now?: () => number } = {}
): Promise<RelayServer> {
  const now = options.now ?? (() => Date.now());
  const pending = new Map<string, number>();
  const locks = new Map<string, Promise<void>>();
  const gate = createRelayGate();
  let activeSweep:
    { now: number; promise: Promise<void>; failed: boolean } | undefined;
  let queuedSweep:
    | {
        now: number;
        promise: Promise<void>;
        resolve: () => void;
        reject: (error: unknown) => void;
      }
    | undefined;
  const startSweep = (sweepNow: number): Promise<void> => {
    const entry: { now: number; promise: Promise<void>; failed: boolean } = {
      now: sweepNow,
      promise: Promise.resolve(),
      failed: false,
    };
    const promise = gate.write(async () => {
      try {
        await sweepRelay(config, sweepNow, pending);
        pruneExpiredPending(pending, sweepNow);
      } catch (error) {
        entry.failed = true;
        throw error;
      }
    });
    entry.promise = promise;
    activeSweep = entry;
    const onSettled = () => {
      if (activeSweep !== entry) return;
      const next = queuedSweep;
      queuedSweep = undefined;
      if (!next) {
        activeSweep = undefined;
        return;
      }
      const nextPromise = startSweep(next.now);
      void nextPromise.then(next.resolve, next.reject);
    };
    void promise.then(onSettled, onSettled);
    return promise;
  };
  const runSweep = (currentNow: number): Promise<void> => {
    if (activeSweep) {
      if (!activeSweep.failed && currentNow <= activeSweep.now) {
        return activeSweep.promise;
      }
      if (queuedSweep) {
        queuedSweep.now = Math.max(queuedSweep.now, currentNow);
        return queuedSweep.promise;
      }
      let resolve!: () => void;
      let reject!: (error: unknown) => void;
      const promise = new Promise<void>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      queuedSweep = { now: currentNow, promise, resolve, reject };
      return promise;
    }
    return startSweep(currentNow);
  };
  const cert = readFileSync(config.tls.certPath);
  const key = readFileSync(config.tls.keyPath);
  const server = createServer({ cert, key }, (request, response) => {
    void handle(
      config,
      now,
      pending,
      locks,
      gate,
      runSweep,
      request,
      response
    ).catch((error: unknown) => {
      const failure = asFailure(error);
      const closeConnection = failure.status === 413 || !request.complete;
      sendJson(
        request,
        response,
        failure.status,
        { error: failure.message, code: failure.code },
        closeConnection,
        failure.headers
      );
    });
  });
  await new Promise<void>((resolve, reject) => {
    const onError = (error: Error) => reject(error);
    server.once('error', onError);
    server.listen(config.listen.port, config.listen.host, () => {
      server.off('error', onError);
      resolve();
    });
  });
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('V5 exchange relay did not bind a port.');
  }
  const host = endpointHost(config.listen.host);
  return {
    url: `https://${host}:${address.port}`,
    close: () =>
      new Promise((resolve, reject) => {
        server.closeAllConnections();
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}

class RelayFailure extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code: string,
    readonly headers?: Record<string, string>
  ) {
    super(message);
  }
}

async function handle(
  config: RelayConfig,
  now: () => number,
  pending: Map<string, number>,
  locks: Map<string, Promise<void>>,
  gate: RelayGate,
  runSweep: (currentNow: number) => Promise<void>,
  request: IncomingMessage,
  response: ServerResponse
): Promise<void> {
  const url = new URL(request.url ?? '/', 'https://relay.local');
  const offerMatch = /^\/v1\/offers\/(sha256-[0-9a-f]{64})$/.exec(url.pathname);
  const decisionMatch = /^\/v1\/offers\/(sha256-[0-9a-f]{64})\/decision$/.exec(
    url.pathname
  );
  const blobMatch = /^\/v1\/blobs\/([0-9a-f]{64})$/.exec(url.pathname);
  const isPutBlob = request.method === 'PUT' && blobMatch !== null;
  const isPostOffer =
    request.method === 'POST' && url.pathname === '/v1/offers';
  const isGetOffer = request.method === 'GET' && offerMatch !== null;
  const isPostDecision = request.method === 'POST' && decisionMatch !== null;
  const isGetBlob = request.method === 'GET' && blobMatch !== null;
  if (
    !isPutBlob &&
    !isPostOffer &&
    !isGetOffer &&
    !isPostDecision &&
    !isGetBlob
  ) {
    throw new RelayFailure(
      404,
      'V5 exchange route was not found.',
      'not_found'
    );
  }
  await runSweep(now());
  if (isPutBlob) {
    await storeBlob(
      config,
      now,
      blobMatch[1],
      pending,
      locks,
      gate,
      request,
      response
    );
    return;
  }
  if (isPostOffer) {
    await storeOffer(config, now, pending, locks, gate, request, response);
    return;
  }
  if (isGetOffer) {
    const { bytes } = await gate.read(() =>
      loadActiveRelayOffer(config, offerMatch[1], now())
    );
    sendBytes(request, response, 200, 'application/cbor', bytes);
    return;
  }
  if (isPostDecision) {
    await storeDecision(
      config,
      now,
      decisionMatch[1],
      locks,
      gate,
      request,
      response
    );
    return;
  }
  if (isGetBlob) {
    await sendBlob(config, now, blobMatch[1], gate, request, response);
    return;
  }
}

async function storeBlob(
  config: RelayConfig,
  now: () => number,
  sha256: string,
  pending: Map<string, number>,
  locks: Map<string, Promise<void>>,
  gate: RelayGate,
  request: IncomingMessage,
  response: ServerResponse
): Promise<void> {
  const bytes = await readBody(request, config.maxBytes);
  if (createHash('sha256').update(bytes).digest('hex') !== sha256) {
    throw new RelayFailure(
      400,
      'V5 exchange artifact digest mismatch.',
      'digest-mismatch'
    );
  }
  const file = blobPath(config.storePath, sha256);
  await gate.read(() =>
    withKeyLock(locks, `blob:${sha256}`, async () => {
      const current = await readOptionalFile(file);
      if (current !== undefined) {
        if (!current.equals(Buffer.from(bytes))) {
          throw new RelayFailure(
            409,
            'V5 exchange relay already holds different bytes for this digest.',
            'digest-mismatch'
          );
        }
        pending.set(sha256, now());
        return;
      }
      await writeBytesAtomic(file, bytes);
      pending.set(sha256, now());
    })
  );
  sendJson(request, response, 201, { sha256 });
}

async function storeOffer(
  config: RelayConfig,
  now: () => number,
  pending: Map<string, number>,
  locks: Map<string, Promise<void>>,
  gate: RelayGate,
  request: IncomingMessage,
  response: ServerResponse
): Promise<void> {
  const bytes = await readBody(request, KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1);
  // Decode checks the CBOR shape. The relay does not check the signature.
  const offer = decodeOffer(bytes);
  await acceptOffer(
    config,
    now,
    pending,
    locks,
    gate,
    offer,
    bytes,
    request,
    response
  );
}

async function acceptOffer(
  config: RelayConfig,
  now: () => number,
  pending: Map<string, number>,
  locks: Map<string, Promise<void>>,
  gate: RelayGate,
  offer: KnowledgeExchangeOfferV1,
  bytes: Uint8Array,
  request: IncomingMessage,
  response: ServerResponse
): Promise<void> {
  if (!offer.keyId || !config.senders.includes(offer.keyId)) {
    throw new RelayFailure(
      403,
      'V5 exchange relay sender is not allowed.',
      'unauthorized-sender'
    );
  }
  if (offer.sizeBytes > config.maxBytes) {
    throw new RelayFailure(
      413,
      'V5 exchange body exceeds the size limit.',
      'oversized'
    );
  }
  const blob = blobPath(config.storePath, offer.sha256);
  const file = offerPath(config.storePath, offer.offerId);
  await gate.read(() =>
    withKeyLock(locks, `blob:${offer.sha256}`, () =>
      withKeyLock(locks, `offer:${offer.offerId}`, async () => {
        const commitNow = now();
        if (commitNow < offer.issuedAt || commitNow >= offer.expiresAt) {
          throw new RelayFailure(
            410,
            'V5 exchange offer is outside its validity window.',
            'expired'
          );
        }
        const stored = await readOptionalFile(blob);
        if (stored === undefined) {
          throw new RelayFailure(
            404,
            'V5 exchange artifact is not in the store.',
            'not_found'
          );
        }
        if (
          stored.length !== offer.sizeBytes ||
          createHash('sha256').update(stored).digest('hex') !== offer.sha256
        ) {
          throw new RelayFailure(
            400,
            'V5 exchange artifact digest mismatch.',
            'digest-mismatch'
          );
        }
        const current = await readOptionalFile(file);
        if (current !== undefined) {
          if (!current.equals(Buffer.from(bytes))) {
            throw new RelayFailure(
              409,
              'V5 exchange relay already holds different bytes for this offer.',
              'offer-mismatch'
            );
          }
          return;
        }
        await writeBytesAtomic(file, bytes);
        pending.delete(offer.sha256);
      })
    )
  );
  sendJson(request, response, 201, { offerId: offer.offerId });
}

async function storeDecision(
  config: RelayConfig,
  now: () => number,
  offerId: string,
  locks: Map<string, Promise<void>>,
  gate: RelayGate,
  request: IncomingMessage,
  response: ServerResponse
): Promise<void> {
  const bytes = await readBody(request, KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1);
  let decision;
  try {
    decision = decodeKnowledgeExchangeDecisionV1(bytes);
  } catch (error) {
    throw new RelayFailure(
      400,
      error instanceof Error
        ? error.message
        : 'V5 exchange decision is malformed.',
      'malformed'
    );
  }
  if (decision.offerId !== offerId || decision.decision !== 'accept') {
    throw new RelayFailure(
      400,
      'V5 exchange decision offer binding mismatch.',
      'binding'
    );
  }
  const file = decisionPath(config.storePath, decision.decisionId);
  await gate.read(async () => {
    const commitNow = now();
    const { offer } = await loadActiveRelayOffer(config, offerId, commitNow);
    validateRelayDecisionForOffer(offer, decision, commitNow);
    await withKeyLock(locks, `decision:${decision.decisionId}`, async () => {
      const current = await readOptionalFile(file);
      if (current !== undefined) {
        if (!current.equals(Buffer.from(bytes))) {
          throw new RelayFailure(
            409,
            'V5 exchange relay already holds different bytes for this decision.',
            'decision-mismatch'
          );
        }
        return;
      }
      await writeBytesAtomic(file, bytes);
    });
  });
  sendJson(request, response, 200, { decisionId: decision.decisionId });
}

async function sendBlob(
  config: RelayConfig,
  now: () => number,
  sha256: string,
  gate: RelayGate,
  request: IncomingMessage,
  response: ServerResponse
): Promise<void> {
  const header = request.headers['knolo-decision'];
  if (typeof header !== 'string' || !header) {
    throw new RelayFailure(
      401,
      'V5 exchange decision is required.',
      'unauthenticated'
    );
  }
  if (
    header.length > MAX_DECISION_HEADER_LENGTH ||
    !BASE64URL.test(header) ||
    header.length % 4 === 1
  ) {
    throw new RelayFailure(
      400,
      'V5 exchange decision is malformed.',
      'malformed'
    );
  }
  const decoded = Buffer.from(header, 'base64url');
  if (
    decoded.length > KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1 ||
    decoded.toString('base64url') !== header
  ) {
    throw new RelayFailure(
      400,
      'V5 exchange decision is malformed.',
      'malformed'
    );
  }
  let decision;
  try {
    decision = decodeKnowledgeExchangeDecisionV1(new Uint8Array(decoded));
  } catch (error) {
    throw new RelayFailure(
      400,
      error instanceof Error
        ? error.message
        : 'V5 exchange decision is malformed.',
      'malformed'
    );
  }
  if (decision.decision !== 'accept') {
    throw new RelayFailure(
      403,
      'V5 exchange decision is not an acceptance.',
      'rejected'
    );
  }
  const bytes = await gate.read(async () => {
    const commitNow = now();
    const { offer } = await loadActiveRelayOffer(
      config,
      decision.offerId,
      commitNow
    );
    validateRelayDecisionForOffer(offer, decision, commitNow);
    if (offer.sha256 !== sha256) {
      throw new RelayFailure(
        400,
        'V5 exchange artifact digest mismatch.',
        'digest-mismatch'
      );
    }
    return readBlobFile(config.storePath, sha256);
  });
  const range = parseRange(request.headers.range, bytes.length);
  const slice = bytes.subarray(range.start, range.end + 1);
  const full = range.start === 0 && range.end === bytes.length - 1;
  writeResponse(
    request,
    response,
    full ? 200 : 206,
    {
      'content-type': 'application/octet-stream',
      'accept-ranges': 'bytes',
      ...(full
        ? {}
        : {
            'content-range': `bytes ${range.start}-${range.end}/${bytes.length}`,
          }),
    },
    Buffer.from(slice)
  );
}

export async function sweepRelay(
  config: RelayConfig,
  now: number,
  pending?: ReadonlyMap<string, number>
): Promise<void> {
  const offersDir = path.join(config.storePath, 'offers');
  const names = await readNames(offersDir);
  const referenced = new Set<string>();
  const dropped = new Set<string>();
  let incompleteOfferScan = false;
  for (const name of names) {
    if (!name.endsWith('.cbor')) continue;
    const file = path.join(offersDir, name);
    const result = await readOptionalSweepFile(file);
    if (result.kind === 'missing') continue;
    if (result.kind === 'unreadable') {
      incompleteOfferScan = true;
      continue;
    }
    let offer: KnowledgeExchangeOfferV1;
    try {
      offer = decodeOffer(new Uint8Array(result.bytes));
    } catch {
      await rmOptional(file);
      continue;
    }
    if (now - offer.expiresAt >= config.retentionMs) {
      dropped.add(offer.sha256);
      await rmOptional(file);
      continue;
    }
    referenced.add(offer.sha256);
  }
  const decisionsDir = path.join(config.storePath, 'decisions');
  for (const name of await readNames(decisionsDir)) {
    if (!name.endsWith('.cbor')) continue;
    const file = path.join(decisionsDir, name);
    const result = await readOptionalSweepFile(file);
    if (result.kind !== 'ok') continue;
    let decision: KnowledgeExchangeDecisionV1;
    try {
      decision = decodeKnowledgeExchangeDecisionV1(
        new Uint8Array(result.bytes)
      );
    } catch {
      await rmOptional(file);
      continue;
    }
    if (now - decision.expiresAt >= config.retentionMs) {
      await rmOptional(file);
    }
  }
  if (!incompleteOfferScan) {
    for (const sha256 of dropped) {
      if (!referenced.has(sha256) && !isPendingBlob(pending, sha256, now)) {
        await rmOptional(blobPath(config.storePath, sha256));
      }
    }
    const blobsDir = path.join(config.storePath, 'blobs');
    for (const name of await readNames(blobsDir)) {
      if (!name.endsWith('.knolo')) continue;
      const sha256 = name.slice(0, -'.knolo'.length);
      if (referenced.has(sha256)) continue;
      if (isPendingBlob(pending, sha256, now)) {
        continue;
      }
      const file = path.join(blobsDir, name);
      let mtime = 0;
      try {
        mtime = (await stat(file)).mtimeMs;
      } catch {
        continue;
      }
      if (now - mtime >= config.retentionMs) await rmOptional(file);
    }
  }
}

function isPendingBlob(
  pending: ReadonlyMap<string, number> | undefined,
  sha256: string,
  now: number
): boolean {
  const uploadedAt = pending?.get(sha256);
  return uploadedAt !== undefined && now - uploadedAt < UPLOAD_GRACE_MS;
}

function pruneExpiredPending(pending: Map<string, number>, now: number): void {
  for (const [sha256, uploadedAt] of pending.entries()) {
    if (now - uploadedAt >= UPLOAD_GRACE_MS) {
      pending.delete(sha256);
    }
  }
}

type RelayGate = {
  read: <T>(fn: () => Promise<T>) => Promise<T>;
  write: <T>(fn: () => Promise<T>) => Promise<T>;
};

function createRelayGate(): RelayGate {
  let activeReaders = 0;
  let writing = false;
  const readerWaiters: Array<() => void> = [];
  const writerWaiters: Array<() => void> = [];

  const wakeReaders = () => {
    while (readerWaiters.length > 0) {
      activeReaders += 1;
      readerWaiters.shift()!();
    }
  };

  const pump = () => {
    if (writing) return;
    if (activeReaders === 0 && writerWaiters.length > 0) {
      writing = true;
      writerWaiters.shift()!();
      return;
    }
    if (writerWaiters.length === 0) {
      wakeReaders();
    }
  };

  return {
    async read<T>(fn: () => Promise<T>): Promise<T> {
      if (!writing && writerWaiters.length === 0) {
        activeReaders += 1;
      } else {
        await new Promise<void>((resolve) => {
          readerWaiters.push(resolve);
        });
      }
      try {
        return await fn();
      } finally {
        activeReaders -= 1;
        pump();
      }
    },
    async write<T>(fn: () => Promise<T>): Promise<T> {
      if (!writing && activeReaders === 0) {
        writing = true;
      } else {
        await new Promise<void>((resolve) => {
          writerWaiters.push(resolve);
        });
      }
      try {
        return await fn();
      } finally {
        writing = false;
        if (readerWaiters.length > 0) {
          wakeReaders();
        } else {
          pump();
        }
      }
    },
  };
}

function errorCode(error: unknown): string | undefined {
  return error && typeof error === 'object' && 'code' in error
    ? (error as { code?: string }).code
    : undefined;
}

async function readOptionalFile(filePath: string): Promise<Buffer | undefined> {
  try {
    return await readFile(filePath);
  } catch (error) {
    if (errorCode(error) === 'ENOENT') {
      return undefined;
    }
    throw error;
  }
}

type SweepReadResult =
  { kind: 'ok'; bytes: Buffer } | { kind: 'missing' } | { kind: 'unreadable' };

async function readOptionalSweepFile(
  filePath: string
): Promise<SweepReadResult> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return { kind: 'ok', bytes: await readFile(filePath) };
    } catch (error) {
      const code = errorCode(error);
      if (code === 'ENOENT') {
        return { kind: 'missing' };
      }
      const retryable =
        process.platform === 'win32' &&
        (code === 'EPERM' || code === 'EACCES' || code === 'EBUSY');
      if (retryable && attempt < WIN32_READ_RETRIES) {
        await new Promise((resolve) => setTimeout(resolve, (attempt + 1) * 10));
        continue;
      }
      return { kind: 'unreadable' };
    }
  }
}

async function rmOptional(filePath: string): Promise<void> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      await rm(filePath, { force: true });
      return;
    } catch (error) {
      const code = errorCode(error);
      if (code === 'ENOENT') return;
      const retryable =
        process.platform === 'win32' &&
        (code === 'EPERM' || code === 'EACCES' || code === 'EBUSY');
      if (!retryable || attempt >= WIN32_RM_RETRIES) {
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, (attempt + 1) * 10));
    }
  }
}

async function withKeyLock<T>(
  locks: Map<string, Promise<void>>,
  key: string,
  fn: () => Promise<T>
): Promise<T> {
  const previous = locks.get(key) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const tail = previous.then(() => current);
  locks.set(key, tail);
  await previous;
  try {
    return await fn();
  } finally {
    release();
    if (locks.get(key) === tail) {
      locks.delete(key);
    }
  }
}

async function loadActiveRelayOffer(
  config: RelayConfig,
  expectedOfferId: string,
  now: number
): Promise<{ offer: KnowledgeExchangeOfferV1; bytes: Uint8Array }> {
  const bytes = await readOfferFile(config.storePath, expectedOfferId);
  const offer = decodeOffer(bytes);
  if (offer.offerId !== expectedOfferId) {
    throw new RelayFailure(400, 'V5 exchange offer ID mismatch.', 'binding');
  }
  if (now < offer.issuedAt || now >= offer.expiresAt) {
    throw new RelayFailure(
      410,
      'V5 exchange offer is outside its validity window.',
      'expired'
    );
  }
  return { offer, bytes };
}

function validateRelayDecisionForOffer(
  offer: KnowledgeExchangeOfferV1,
  decision: KnowledgeExchangeDecisionV1,
  now: number
): void {
  if (
    decision.offerId !== offer.offerId ||
    decision.sender !== offer.sender ||
    decision.recipient !== offer.recipient ||
    decision.offerRoot !== exchangeOfferRootV1(offer)
  ) {
    throw new RelayFailure(
      400,
      'V5 exchange decision offer binding mismatch.',
      'binding'
    );
  }
  if (now < decision.issuedAt || now >= decision.expiresAt) {
    throw new RelayFailure(
      410,
      'V5 exchange decision is outside its validity window.',
      'expired'
    );
  }
  if (decision.expiresAt > offer.expiresAt) {
    throw new RelayFailure(
      400,
      'V5 exchange decision expires after the offer.',
      'binding'
    );
  }
}

function decodeOffer(bytes: Uint8Array): KnowledgeExchangeOfferV1 {
  try {
    return decodeKnowledgeExchangeOfferV1(bytes);
  } catch (error) {
    throw new RelayFailure(
      400,
      error instanceof Error
        ? error.message
        : 'V5 exchange offer is malformed.',
      'malformed'
    );
  }
}

function readBody(
  request: IncomingMessage,
  limit: number
): Promise<Uint8Array> {
  if (!Number.isSafeInteger(limit) || limit < 0) {
    return Promise.reject(
      new Error('V5 exchange request size limit is invalid.')
    );
  }
  const contentLength = request.headers['content-length'];
  let declared: number | undefined;
  if (contentLength !== undefined) {
    if (Array.isArray(contentLength) || !/^\d+$/.test(contentLength.trim())) {
      request.resume();
      return Promise.reject(
        new RelayFailure(
          400,
          'V5 exchange content-length is malformed.',
          'malformed'
        )
      );
    }
    declared = Number(contentLength.trim());
    if (!Number.isSafeInteger(declared) || declared > limit) {
      request.resume();
      return Promise.reject(
        new RelayFailure(
          413,
          'V5 exchange body exceeds the size limit.',
          'oversized'
        )
      );
    }
  }
  if (request.readableAborted) {
    return Promise.reject(
      new RelayFailure(
        400,
        'V5 exchange request body was truncated.',
        'malformed'
      )
    );
  }
  if (request.readableEnded) {
    if (
      request.complete === false ||
      (declared !== undefined && declared > 0)
    ) {
      return Promise.reject(
        new RelayFailure(
          400,
          'V5 exchange request body was truncated.',
          'malformed'
        )
      );
    }
    return Promise.resolve(new Uint8Array());
  }
  if (request.destroyed) {
    return Promise.reject(
      new RelayFailure(
        400,
        'V5 exchange request body was truncated.',
        'malformed'
      )
    );
  }
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let settled = false;
    const cleanup = (keepErrorGuard: boolean) => {
      request.off('data', onData);
      request.off('end', onEnd);
      request.off('aborted', onAborted);
      request.off('close', onClose);
      request.off('error', onError);
      if (
        keepErrorGuard &&
        typeof request.listenerCount === 'function' &&
        request.listenerCount('error') === 0
      ) {
        request.on('error', () => undefined);
      }
    };
    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      cleanup(!request.readableEnded && !request.destroyed);
      chunks.length = 0;
      reject(error);
    };
    const onData = (chunk: Buffer | Uint8Array | string) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += buf.length;
      if (size > limit) {
        request.resume();
        fail(
          new RelayFailure(
            413,
            'V5 exchange body exceeds the size limit.',
            'oversized'
          )
        );
        return;
      }
      chunks.push(buf);
    };
    const onEnd = () => {
      if (settled) return;
      if (!request.complete || (declared !== undefined && size !== declared)) {
        fail(
          new RelayFailure(
            400,
            'V5 exchange request body was truncated.',
            'malformed'
          )
        );
        return;
      }
      settled = true;
      cleanup(false);
      resolve(new Uint8Array(Buffer.concat(chunks)));
    };
    const onAborted = () => {
      fail(
        new RelayFailure(
          400,
          'V5 exchange request body was truncated.',
          'malformed'
        )
      );
    };
    const onClose = () => {
      if (!settled) {
        fail(
          new RelayFailure(
            400,
            'V5 exchange request body was truncated.',
            'malformed'
          )
        );
      }
    };
    const onError = (error: Error) => fail(error);
    request.on('data', onData);
    request.on('end', onEnd);
    request.on('aborted', onAborted);
    request.on('close', onClose);
    request.on('error', onError);
  });
}

function parseRange(
  header: string | string[] | undefined,
  size: number
): { start: number; end: number } {
  if (header === undefined) return { start: 0, end: size - 1 };
  const rangeHeaders = { 'content-range': `bytes */${size}` };
  if (Array.isArray(header)) {
    throw new RelayFailure(
      416,
      'V5 exchange range is malformed.',
      'range',
      rangeHeaders
    );
  }
  const match = /^bytes=(\d+)-(\d*)$/.exec(header);
  if (!match) {
    throw new RelayFailure(
      416,
      'V5 exchange range is malformed.',
      'range',
      rangeHeaders
    );
  }
  const start = Number(match[1]);
  const end = match[2] ? Number(match[2]) : size - 1;
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start < 0 ||
    end < start ||
    end >= size
  ) {
    throw new RelayFailure(
      416,
      'V5 exchange range is malformed.',
      'range',
      rangeHeaders
    );
  }
  return { start, end };
}

function armCloseLinger(response: ServerResponse): void {
  const socket = response.socket;
  if (socket && !socket.destroyed) {
    const timer = setTimeout(() => {
      if (!socket.destroyed) socket.destroy();
    }, OVERSIZED_LINGER_MS);
    timer.unref();
    socket.once('close', () => clearTimeout(timer));
  }
}

function writeResponse(
  request: IncomingMessage,
  response: ServerResponse,
  status: number,
  headers: Record<string, string>,
  body: Buffer,
  closeConnection = false
): void {
  if (response.headersSent || response.destroyed || response.writableEnded) {
    return;
  }
  const shouldClose = closeConnection || !request.complete;
  if (shouldClose) {
    request.resume();
  }
  response.writeHead(status, {
    ...headers,
    'content-length': String(body.length),
    'cache-control': 'no-store',
    ...(shouldClose ? { connection: 'close' } : {}),
  });
  if (shouldClose) {
    armCloseLinger(response);
  }
  response.end(body);
}

function sendJson(
  request: IncomingMessage,
  response: ServerResponse,
  status: number,
  body: unknown,
  closeConnection = false,
  extraHeaders?: Record<string, string>
): void {
  writeResponse(
    request,
    response,
    status,
    {
      ...extraHeaders,
      'content-type': 'application/json',
    },
    Buffer.from(JSON.stringify(body)),
    closeConnection
  );
}

function sendBytes(
  request: IncomingMessage,
  response: ServerResponse,
  status: number,
  type: string,
  bytes: Uint8Array
): void {
  writeResponse(
    request,
    response,
    status,
    { 'content-type': type },
    Buffer.from(bytes)
  );
}

function asFailure(error: unknown): RelayFailure {
  if (error instanceof RelayFailure) return error;
  const code = errorCode(error);
  if (code === 'ENOENT') {
    return new RelayFailure(
      404,
      'V5 exchange object was not found.',
      'not_found'
    );
  }
  if (code === 'ERR_INVALID_URL') {
    return new RelayFailure(
      400,
      'V5 exchange request URL is malformed.',
      'malformed'
    );
  }
  return new RelayFailure(500, 'V5 exchange internal error.', 'internal');
}

function own(record: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

async function readNames(directory: string): Promise<string[]> {
  try {
    return await readdir(directory);
  } catch (error) {
    if (
      error &&
      typeof error === 'object' &&
      'code' in error &&
      (error as { code?: string }).code === 'ENOENT'
    ) {
      return [];
    }
    throw error;
  }
}

function endpointHost(host: string): string {
  if (host === '0.0.0.0') return '127.0.0.1';
  return isIP(host) === 6 ? `[${host}]` : host;
}

function parseListen(value: string): { host: string; port: number } {
  const match = /^(127\.0\.0\.1|::1|0\.0\.0\.0):(\d+)$/.exec(value);
  if (!match) {
    throw new Error(
      'V5 exchange relay listen must be 127.0.0.1, ::1, or 0.0.0.0 with a port.'
    );
  }
  const port = Number(match[2]);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error('V5 exchange relay listen port is invalid.');
  }
  return { host: match[1], port };
}

function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`V5 exchange relay ${label} must be an object.`);
  }
  return value as Record<string, unknown>;
}

function asString(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value) {
    throw new Error(`V5 exchange relay ${label} must be a string.`);
  }
  return value;
}

function asStringArray(value: unknown, label: string): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    throw new Error(`V5 exchange relay ${label} must be an array of strings.`);
  }
  return value as string[];
}

function asNonNegative(value: unknown, label: string, minimum: number): number {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    value < minimum
  ) {
    throw new Error(
      `V5 exchange relay ${label} must be an integer of at least ${minimum}.`
    );
  }
  return value;
}
