import {
  createPrivateKey,
  createPublicKey,
  sign,
  verify,
  type KeyObject,
} from 'node:crypto';
import { appendFile, readFile } from 'node:fs/promises';
import * as path from 'node:path';

import {
  canonicalCbor,
  digestDomain,
  type CborValue,
  type Digest,
  type Ed25519AuthorityKeyringV1,
} from '@knolo/core';

import { canonicalJson, parseDigest } from './encode.js';
import {
  KNOLO_RUNLOG_CHECKPOINT_VERSION,
  RUNLOG_CHECKPOINT_DOMAIN,
  RUNLOG_CHECKPOINTS_FILE,
  RUNLOG_FILE,
  type RunLogEntryV1,
} from './types.js';
import { verifyRunLog } from './verify.js';

export type RunCheckpointSignatureV1 = {
  algorithm: 'Ed25519';
  keyId: string;
  value: string;
};

export type RunCheckpointAnchorV1 = {
  type: 'rfc3161';
  token: string;
};

export type RunCheckpointV1 = {
  version: typeof KNOLO_RUNLOG_CHECKPOINT_VERSION;
  runId: string;
  seq: number;
  entryCount: number;
  head: Digest;
  signature?: RunCheckpointSignatureV1;
  anchors?: RunCheckpointAnchorV1[];
};

export type RunCheckpointSignerV1 = {
  keyId: string;
  sign(bytes: Uint8Array): Promise<Uint8Array> | Uint8Array;
};

export type VerifyRunCheckpointTrustV1 = {
  keys?: Ed25519AuthorityKeyringV1;
  timestampRoots?: Uint8Array[];
  now?: number;
  requireSignature?: boolean;
  requireAnchor?: boolean;
};

const RUN_ID = /^run_[a-f0-9]{24}$/;
const DIGEST = /^sha256-[a-f0-9]{64}$/;

export function checkpointPayload(checkpoint: {
  version: string;
  runId: string;
  seq: number;
  entryCount: number;
  head: string;
}): Digest {
  return digestDomain(
    RUNLOG_CHECKPOINT_DOMAIN,
    canonicalCbor({
      entryCount: checkpoint.entryCount,
      head: checkpoint.head,
      runId: checkpoint.runId,
      seq: checkpoint.seq,
      version: checkpoint.version,
    } as unknown as CborValue)
  );
}

export async function readRunCheckpoints(
  dir: string
): Promise<RunCheckpointV1[]> {
  let text: string;
  try {
    text = await readFile(path.join(dir, RUNLOG_CHECKPOINTS_FILE), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
  if (!text) return [];
  if (!text.endsWith('\n')) {
    throw new Error('Run log checkpoint file is truncated.');
  }
  return text
    .slice(0, -1)
    .split('\n')
    .map((line, index) => {
      if (!line) throw new Error(`Run log checkpoint ${index} is empty.`);
      const parsed = JSON.parse(line) as RunCheckpointV1;
      if (canonicalJson(parsed) !== line) {
        throw new Error(`Run log checkpoint ${index} is not canonical JSON.`);
      }
      assertCheckpointShape(parsed);
      return parsed;
    });
}

export async function signRunCheckpoint(
  log: string,
  signer: RunCheckpointSignerV1
): Promise<RunCheckpointV1> {
  if (!signer || typeof signer.keyId !== 'string' || !signer.keyId.trim()) {
    throw new Error('Run log checkpoint signer key id is required.');
  }
  if (typeof signer.sign !== 'function') {
    throw new Error('Run log checkpoint signer is required.');
  }
  const report = await verifyRunLog(log, {
    allowIncomplete: true,
    requireLinkedEvidence: false,
    skipCheckpoints: true,
  });
  if (!report.ok) throw new Error(report.message);
  const dir = await resolveRunDir(log);
  const entries = await readEntries(dir);
  const last = entries[entries.length - 1];
  const unsigned: RunCheckpointV1 = {
    version: KNOLO_RUNLOG_CHECKPOINT_VERSION,
    runId: last.runId,
    seq: last.seq,
    entryCount: entries.length,
    head: last.entryDigest,
  };
  const payload = checkpointPayload(unsigned);
  const signature = await signer.sign(digestBytes(payload));
  if (!(signature instanceof Uint8Array) || signature.byteLength !== 64) {
    throw new Error('Run log checkpoint signature must be 64 bytes.');
  }
  const checkpoint: RunCheckpointV1 = {
    ...unsigned,
    signature: {
      algorithm: 'Ed25519',
      keyId: signer.keyId,
      value: Buffer.from(signature).toString('base64'),
    },
  };
  await appendFile(
    path.join(dir, RUNLOG_CHECKPOINTS_FILE),
    `${canonicalJson(checkpoint)}\n`,
    { mode: 0o600 }
  );
  return checkpoint;
}

export async function writeRunCheckpoint(
  dir: string,
  checkpoint: RunCheckpointV1
): Promise<void> {
  assertCheckpointShape(checkpoint);
  await appendFile(
    path.join(dir, RUNLOG_CHECKPOINTS_FILE),
    `${canonicalJson(checkpoint)}\n`,
    { mode: 0o600 }
  );
}

export async function verifyRunCheckpoints(
  dir: string,
  entries: RunLogEntryV1[],
  trust: VerifyRunCheckpointTrustV1 = {}
): Promise<{ signed: boolean; anchored: boolean }> {
  const checkpoints = await readRunCheckpoints(dir);
  if (checkpoints.length === 0) {
    if (trust.requireSignature) {
      throw new Error('Run log signature is required.');
    }
    if (trust.requireAnchor) {
      throw new Error('Run log timestamp anchor is required.');
    }
    return { signed: false, anchored: false };
  }
  let signed = false;
  let anchored = false;
  const now = trust.now ?? Date.now();
  for (const [index, checkpoint] of checkpoints.entries()) {
    if (checkpoint.runId !== entries[0].runId) {
      throw new Error(`Run log checkpoint ${index} run id does not match.`);
    }
    const entry = entries[checkpoint.seq];
    if (!entry || checkpoint.entryCount !== checkpoint.seq + 1) {
      throw new Error(
        `Run log checkpoint ${index} does not match the recorded chain.`
      );
    }
    if (entry.entryDigest !== checkpoint.head) {
      throw new Error(
        `Run log checkpoint ${index} head does not match the entry digest.`
      );
    }
    if (checkpoint.signature) {
      const hasKeys = Boolean(
        trust.keys && Array.isArray(trust.keys.keys) && trust.keys.keys.length
      );
      if (hasKeys || trust.requireSignature) {
        verifyCheckpointSignature(checkpoint, trust.keys, now);
        signed = true;
      }
    } else if (trust.requireSignature) {
      throw new Error('Run log signature is required.');
    }
    if (checkpoint.anchors?.length) {
      const { verifyRfc3161Anchor } = await import('./anchor.js');
      for (const anchor of checkpoint.anchors) {
        await verifyRfc3161Anchor(
          checkpoint.head,
          anchor,
          trust.timestampRoots
        );
      }
      anchored = true;
    }
  }
  if (trust.requireSignature && !signed) {
    throw new Error('Run log signature is required.');
  }
  if (trust.requireAnchor && !anchored) {
    throw new Error('Run log timestamp anchor is required.');
  }
  return { signed, anchored };
}

export function signerFromKeyFile(keyFile: string, keyId: string) {
  return {
    keyId,
    async sign(bytes: Uint8Array) {
      const privateKey = await loadPrivateKey(keyFile);
      return new Uint8Array(sign(null, Buffer.from(bytes), privateKey));
    },
  };
}

export async function loadKeyringFile(
  keyFile: string
): Promise<Ed25519AuthorityKeyringV1> {
  const parsed = JSON.parse(await readFile(keyFile, 'utf8')) as {
    keys?: Array<{
      principal?: string;
      keyId?: string;
      publicKey?: string;
      notBefore?: number;
      notAfter?: number;
      revokedAt?: number;
    }>;
  };
  if (!parsed || !Array.isArray(parsed.keys) || parsed.keys.length === 0) {
    throw new Error('Run log keyring must contain keys.');
  }
  return {
    keys: parsed.keys.map((key, index) => {
      if (
        typeof key.principal !== 'string' ||
        !key.principal.trim() ||
        typeof key.keyId !== 'string' ||
        !key.keyId.trim() ||
        typeof key.publicKey !== 'string'
      ) {
        throw new Error(`Run log keyring key ${index} is invalid.`);
      }
      return {
        principal: key.principal,
        keyId: key.keyId,
        publicKey: decodePublicKey(key.publicKey),
        ...(key.notBefore !== undefined ? { notBefore: key.notBefore } : {}),
        ...(key.notAfter !== undefined ? { notAfter: key.notAfter } : {}),
        ...(key.revokedAt !== undefined ? { revokedAt: key.revokedAt } : {}),
      };
    }),
  };
}

function verifyCheckpointSignature(
  checkpoint: RunCheckpointV1,
  keyring: Ed25519AuthorityKeyringV1 | undefined,
  now: number
): void {
  if (!checkpoint.signature) {
    throw new Error('Run log checkpoint signature is missing.');
  }
  if (!keyring || !Array.isArray(keyring.keys) || keyring.keys.length === 0) {
    throw new Error('Run log signature verification needs trusted keys.');
  }
  const trusted = keyring.keys.filter(
    (key) => key.keyId === checkpoint.signature?.keyId
  );
  if (trusted.length !== 1) {
    throw new Error('Run log checkpoint key is unknown.');
  }
  const key = trusted[0];
  if (key.revokedAt !== undefined && now >= key.revokedAt) {
    throw new Error('Run log checkpoint key is revoked.');
  }
  if (
    (key.notBefore !== undefined && now < key.notBefore) ||
    (key.notAfter !== undefined && now >= key.notAfter)
  ) {
    throw new Error('Run log checkpoint key is expired.');
  }
  const publicKey = publicKeyFromRaw(key.publicKey);
  const payload = checkpointPayload(checkpoint);
  const ok = verify(
    null,
    Buffer.from(digestBytes(payload)),
    publicKey,
    Buffer.from(checkpoint.signature.value, 'base64')
  );
  if (!ok) throw new Error('Run log checkpoint signature is invalid.');
}

function assertCheckpointShape(checkpoint: RunCheckpointV1): void {
  if (
    !checkpoint ||
    checkpoint.version !== KNOLO_RUNLOG_CHECKPOINT_VERSION ||
    typeof checkpoint.runId !== 'string' ||
    !RUN_ID.test(checkpoint.runId) ||
    !Number.isSafeInteger(checkpoint.seq) ||
    checkpoint.seq < 0 ||
    !Number.isSafeInteger(checkpoint.entryCount) ||
    checkpoint.entryCount !== checkpoint.seq + 1 ||
    typeof checkpoint.head !== 'string' ||
    !DIGEST.test(checkpoint.head)
  ) {
    throw new Error('Run log checkpoint is malformed.');
  }
  if (checkpoint.signature) {
    if (
      checkpoint.signature.algorithm !== 'Ed25519' ||
      typeof checkpoint.signature.keyId !== 'string' ||
      !checkpoint.signature.keyId.trim() ||
      typeof checkpoint.signature.value !== 'string'
    ) {
      throw new Error('Run log checkpoint signature is malformed.');
    }
  }
  if (checkpoint.anchors) {
    if (!Array.isArray(checkpoint.anchors)) {
      throw new Error('Run log checkpoint anchors are malformed.');
    }
    for (const anchor of checkpoint.anchors) {
      if (
        !anchor ||
        anchor.type !== 'rfc3161' ||
        typeof anchor.token !== 'string' ||
        !anchor.token
      ) {
        throw new Error('Run log checkpoint anchor is malformed.');
      }
    }
  }
}

async function resolveRunDir(log: string): Promise<string> {
  const resolved = path.resolve(log);
  if (path.basename(resolved) === RUNLOG_FILE) return path.dirname(resolved);
  return resolved;
}

async function readEntries(dir: string): Promise<RunLogEntryV1[]> {
  const text = await readFile(path.join(dir, RUNLOG_FILE), 'utf8');
  return text
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as RunLogEntryV1);
}

function digestBytes(digest: string): Uint8Array {
  parseDigest(digest, 'Run log checkpoint payload');
  return Uint8Array.from(Buffer.from(digest.slice('sha256-'.length), 'hex'));
}

async function loadPrivateKey(keyFile: string): Promise<KeyObject> {
  const keyJson = JSON.parse(await readFile(keyFile, 'utf8')) as {
    privateKey?: string;
    seed?: string;
  };
  const privateBytes = Buffer.from(
    keyJson.privateKey ?? keyJson.seed ?? '',
    'base64'
  );
  if (privateBytes.length === 32) {
    return createPrivateKey({
      key: Buffer.concat([
        Buffer.from('302e020100300506032b657004220420', 'hex'),
        privateBytes,
      ]),
      format: 'der',
      type: 'pkcs8',
    });
  }
  if (privateBytes.length < 32) {
    throw new Error('Checkpoint key must contain a base64 privateKey or seed.');
  }
  return createPrivateKey({
    key: privateBytes,
    format: derType(privateBytes),
    type: 'pkcs8',
  });
}

function derType(bytes: Buffer): 'der' {
  void bytes;
  return 'der';
}

function decodePublicKey(value: string): Uint8Array {
  const bytes = Buffer.from(value, 'base64');
  if (bytes.length === 32) return new Uint8Array(bytes);
  const key = createPublicKey({ key: bytes, format: 'der', type: 'spki' });
  const raw = key.export({ format: 'der', type: 'spki' });
  return new Uint8Array(raw.subarray(raw.length - 32));
}

function publicKeyFromRaw(bytes: Uint8Array): KeyObject {
  if (bytes.byteLength !== 32) {
    throw new Error('Run log trusted key must be 32 bytes.');
  }
  return createPublicKey({
    key: Buffer.concat([
      Buffer.from('302a300506032b6570032100', 'hex'),
      Buffer.from(bytes),
    ]),
    format: 'der',
    type: 'spki',
  });
}
