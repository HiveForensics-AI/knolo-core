import { createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';

import type { Digest } from '@knolo/core';

import { parseDigest } from './encode.js';
import type { RunCheckpointAnchorV1, RunCheckpointV1 } from './checkpoint.js';
import { writeRunCheckpoint } from './checkpoint.js';

export type TimestampProviderV1 = {
  request(digest: Digest): Promise<Uint8Array>;
};

const TEST_TOKEN = 'knolo-rfc3161-test-v1';
const SHA256_OID = Buffer.from('0609608648016503040201', 'hex');

export class FakeTimestampProvider implements TimestampProviderV1 {
  #privateKey: Uint8Array;
  #publicKey: Uint8Array;
  #clock: () => number;

  constructor(input: {
    privateKey: Uint8Array;
    publicKey: Uint8Array;
    clock?: () => number;
  }) {
    this.#privateKey = input.privateKey;
    this.#publicKey = input.publicKey;
    this.#clock = input.clock ?? Date.now;
  }

  async request(digest: Digest): Promise<Uint8Array> {
    parseDigest(digest, 'Run log anchor digest');
    const body = {
      type: TEST_TOKEN,
      digest,
      time: new Date(this.#clock()).toISOString(),
      publicKey: Buffer.from(this.#publicKey).toString('base64'),
    };
    const signature = sign(
      null,
      Buffer.from(`${body.type}\n${body.digest}\n${body.time}\n`, 'utf8'),
      privateKeyFromSeed(this.#privateKey)
    );
    return Buffer.from(
      JSON.stringify({
        ...body,
        signature: signature.toString('base64'),
      }),
      'utf8'
    );
  }
}

export class Rfc3161TimestampProvider implements TimestampProviderV1 {
  #url: string;

  constructor(url: string) {
    if (typeof url !== 'string' || !/^https?:\/\//u.test(url)) {
      throw new Error('RFC 3161 timestamp URL is required.');
    }
    this.#url = url;
  }

  async request(digest: Digest): Promise<Uint8Array> {
    const imprint = digestBytes(digest);
    const req = buildTimeStampReq(imprint);
    const response = await fetch(this.#url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/timestamp-query' },
      body: req,
    });
    if (!response.ok) {
      throw new Error(`RFC 3161 timestamp request failed: ${response.status}`);
    }
    return new Uint8Array(await response.arrayBuffer());
  }
}

export async function anchorRunCheckpoint(
  logDir: string,
  checkpoint: RunCheckpointV1,
  provider: TimestampProviderV1
): Promise<RunCheckpointV1> {
  if (!provider || typeof provider.request !== 'function') {
    throw new Error('Run log timestamp provider is required.');
  }
  const token = await provider.request(checkpoint.head);
  if (!(token instanceof Uint8Array) || token.byteLength === 0) {
    throw new Error('Run log timestamp token is empty.');
  }
  const next: RunCheckpointV1 = {
    ...checkpoint,
    anchors: [
      ...(checkpoint.anchors ?? []),
      { type: 'rfc3161', token: Buffer.from(token).toString('base64') },
    ],
  };
  await writeRunCheckpoint(logDir, next);
  return next;
}

export async function verifyRfc3161Anchor(
  head: Digest,
  anchor: RunCheckpointAnchorV1,
  timestampRoots?: Uint8Array[]
): Promise<void> {
  if (
    !anchor ||
    anchor.type !== 'rfc3161' ||
    typeof anchor.token !== 'string'
  ) {
    throw new Error('Run log timestamp anchor is malformed.');
  }
  const token = Buffer.from(anchor.token, 'base64');
  if (token.byteLength === 0) {
    throw new Error('Run log timestamp token is empty.');
  }
  if (token[0] === 0x7b) {
    verifyTestToken(head, token, timestampRoots);
    return;
  }
  const imprint = extractRfc3161Imprint(token);
  if (!imprint || !imprint.equals(Buffer.from(digestBytes(head)))) {
    throw new Error('Run log timestamp token is for a different digest.');
  }
  if (timestampRoots?.length) {
    const matched = timestampRoots.some((root) =>
      token.includes(Buffer.from(root))
    );
    if (!matched) {
      throw new Error('Run log timestamp certificate is not trusted.');
    }
  }
}

function verifyTestToken(
  head: Digest,
  token: Buffer,
  timestampRoots?: Uint8Array[]
): void {
  let parsed: {
    type?: string;
    digest?: string;
    time?: string;
    publicKey?: string;
    signature?: string;
  };
  try {
    parsed = JSON.parse(token.toString('utf8')) as typeof parsed;
  } catch {
    throw new Error('Run log timestamp token is invalid.');
  }
  if (
    parsed.type !== TEST_TOKEN ||
    parsed.digest !== head ||
    typeof parsed.time !== 'string' ||
    typeof parsed.publicKey !== 'string' ||
    typeof parsed.signature !== 'string'
  ) {
    throw new Error('Run log timestamp token is for a different digest.');
  }
  const publicKey = Buffer.from(parsed.publicKey, 'base64');
  if (timestampRoots?.length) {
    const trusted = timestampRoots.some((root) =>
      Buffer.from(root).equals(publicKey)
    );
    if (!trusted) {
      throw new Error('Run log timestamp certificate is not trusted.');
    }
  }
  const ok = verify(
    null,
    Buffer.from(`${parsed.type}\n${parsed.digest}\n${parsed.time}\n`, 'utf8'),
    publicKeyFromRaw(publicKey),
    Buffer.from(parsed.signature, 'base64')
  );
  if (!ok) throw new Error('Run log timestamp token signature is invalid.');
}

export function buildTimeStampReq(digest: Uint8Array): Buffer {
  const imprint = derSeq(
    Buffer.concat([
      derSeq(Buffer.concat([SHA256_OID, Buffer.from([0x05, 0x00])])),
      derOctet(Buffer.from(digest)),
    ])
  );
  return derSeq(
    Buffer.concat([derInt(1), imprint, Buffer.from([0x01, 0x01, 0xff])])
  );
}

export function extractRfc3161Imprint(token: Buffer): Buffer | null {
  const needle = Buffer.concat([
    SHA256_OID,
    Buffer.from([0x05, 0x00, 0x04, 0x20]),
  ]);
  const index = token.indexOf(needle);
  if (index < 0) {
    const shortNeedle = Buffer.concat([SHA256_OID, Buffer.from([0x04, 0x20])]);
    const shortIndex = token.indexOf(shortNeedle);
    if (shortIndex < 0) return null;
    return token.subarray(
      shortIndex + shortNeedle.length,
      shortIndex + shortNeedle.length + 32
    );
  }
  return token.subarray(index + needle.length, index + needle.length + 32);
}

function digestBytes(digest: string): Uint8Array {
  parseDigest(digest, 'Run log anchor digest');
  return Uint8Array.from(Buffer.from(digest.slice('sha256-'.length), 'hex'));
}

function derSeq(body: Buffer): Buffer {
  return Buffer.concat([Buffer.from([0x30]), derLen(body.length), body]);
}

function derOctet(body: Buffer): Buffer {
  return Buffer.concat([Buffer.from([0x04]), derLen(body.length), body]);
}

function derInt(value: number): Buffer {
  return Buffer.from([0x02, 0x01, value]);
}

function derLen(length: number): Buffer {
  if (length < 128) return Buffer.from([length]);
  if (length < 256) return Buffer.from([0x81, length]);
  return Buffer.from([0x82, (length >> 8) & 0xff, length & 0xff]);
}

function privateKeyFromSeed(seed: Uint8Array) {
  if (seed.byteLength === 32) {
    return createPrivateKey({
      key: Buffer.concat([
        Buffer.from('302e020100300506032b657004220420', 'hex'),
        Buffer.from(seed),
      ]),
      format: 'der',
      type: 'pkcs8',
    });
  }
  return createPrivateKey({
    key: Buffer.from(seed),
    format: 'der',
    type: 'pkcs8',
  });
}

function publicKeyFromRaw(bytes: Buffer) {
  if (bytes.length !== 32) {
    throw new Error('Run log timestamp key must be 32 bytes.');
  }
  return createPublicKey({
    key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), bytes]),
    format: 'der',
    type: 'spki',
  });
}
