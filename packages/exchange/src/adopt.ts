import { createHash } from 'node:crypto';
import { open, stat } from 'node:fs/promises';
import * as path from 'node:path';
import {
  KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1,
  compareKnowledgeSyncImagesV5,
  decodeKnowledgeExchangeReceiptV1,
  describeKnowledgeExchangeArtifactV1,
} from '@knolo/core';
import { DurableKnowledgeImageStoreV5 } from '@knolo/core/node';
import type { ExchangeConfig } from './config.js';
import {
  loadExchangeIdentity,
  verifyExchangeReceiptSignature,
} from './identity.js';
import { contentCachePath, knoloHome, receiptPath } from './paths.js';

export type ExchangeAdoptResult = {
  storePath: string;
  relation: 'created' | 'equal' | 'remote-ahead';
  stateRoot: string;
};

export async function adoptExchangeReceipt(
  config: ExchangeConfig,
  input: {
    receiptId: string;
    storePath: string;
    homeDir?: string;
    now?: number;
  }
): Promise<ExchangeAdoptResult> {
  if (!config || typeof config !== 'object' || Array.isArray(config))
    throw new Error(
      `V5 exchange adopt config must be an object. Got ${describeType(config)}.`
    );
  const policy = ownProp(
    config as unknown as Record<string, unknown>,
    'policy'
  );
  if (!policy || typeof policy !== 'object' || Array.isArray(policy)) {
    throw new Error(
      `V5 exchange adopt is deny. config.policy must be an object, got ${describeType(policy)}.`
    );
  }
  const adoptPolicy = ownProp(policy as Record<string, unknown>, 'adopt');
  if (adoptPolicy !== 'allow') {
    throw new Error(
      `V5 exchange adopt is deny. config.policy.adopt must be "allow", got ${shownToken(adoptPolicy)}.`
    );
  }
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new Error(
      `V5 exchange adopt input must be an object. Got ${describeType(input)}.`
    );
  const rec = input as Record<string, unknown>;
  const rawStorePath = ownProp(rec, 'storePath');
  if (
    typeof rawStorePath !== 'string' ||
    !rawStorePath.trim() ||
    rawStorePath.includes('\0')
  )
    throw new Error(
      `V5 exchange adopt storePath must be a non-empty string. ${nonEmptyStringReason(rawStorePath)}`
    );
  const rawNow = ownProp(rec, 'now');
  if (
    rawNow !== undefined &&
    (typeof rawNow !== 'number' ||
      !Number.isSafeInteger(rawNow) ||
      Object.is(rawNow, -0) ||
      rawNow < 0)
  )
    throw new Error(
      `V5 exchange adopt now must be a non-negative safe integer. Got ${shownToken(rawNow)}.`
    );
  const rawHomeDir = ownProp(rec, 'homeDir');
  if (
    rawHomeDir !== undefined &&
    (typeof rawHomeDir !== 'string' ||
      !rawHomeDir.trim() ||
      rawHomeDir.includes('\0'))
  )
    throw new Error(
      `V5 exchange adopt homeDir must be a non-empty string. ${nonEmptyStringReason(rawHomeDir)}`
    );
  const rawReceiptId = ownProp(rec, 'receiptId');
  if (
    typeof rawReceiptId !== 'string' ||
    !rawReceiptId.trim() ||
    rawReceiptId.includes('\0')
  )
    throw new Error(
      `V5 exchange adopt receiptId must be a non-empty string. ${nonEmptyStringReason(rawReceiptId)}`
    );
  const receiptId = rawReceiptId;
  const homeDir = rawHomeDir === undefined ? knoloHome() : rawHomeDir;
  const storePath = path.resolve(rawStorePath);
  const receiptFile = receiptPath(homeDir, receiptId);
  const receiptBytes = await readBoundedRegularFile(
    receiptFile,
    KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1,
    'V5 exchange receipt',
    'V5 exchange receipt exceeds wire size limit.'
  );
  const receipt = decodeKnowledgeExchangeReceiptV1(receiptBytes);
  if (receipt.receiptId !== receiptId)
    throw new Error(
      `V5 exchange receipt id mismatch. Expected ${shownToken(receiptId)}, got ${shownToken(receipt.receiptId)}.`
    );
  if (receipt.role !== 'recipient')
    throw new Error(
      `V5 exchange adopt requires a recipient receipt. Got receipt.role=${shownToken(receipt.role)}.`
    );
  if (receipt.decision !== 'accept')
    throw new Error(
      `V5 exchange adopt requires an accepted receipt. Got receipt.decision=${shownToken(receipt.decision)}.`
    );
  if (receipt.verification !== 'verified')
    throw new Error(
      `V5 exchange adopt requires a verified receipt. Got receipt.verification=${shownToken(receipt.verification)}.`
    );
  if (receipt.recipient !== config.identity.principal)
    throw new Error(
      `V5 exchange adopt receipt recipient mismatch. Expected ${shownToken(config.identity.principal)}, got ${shownToken(receipt.recipient)}.`
    );
  if (!config.policy.receive.senders.includes(receipt.sender))
    throw new Error(
      `V5 exchange adopt sender is not allowed by policy. Sender ${shownToken(receipt.sender)} is not in policy.receive.senders.`
    );
  if (receipt.sizeBytes > config.policy.receive.maxBytes)
    throw new Error(
      `V5 exchange adopt artifact exceeds receive maxBytes. receipt.sizeBytes (${receipt.sizeBytes}) exceeds policy.receive.maxBytes (${config.policy.receive.maxBytes}).`
    );
  const identity = await loadExchangeIdentity(config);
  await verifyExchangeReceiptSignature(
    receipt,
    identity.keyring,
    rawNow ?? Date.now()
  );
  const cachedImagePath = contentCachePath(homeDir, receipt.sha256);
  const maxImageBytes = Math.min(
    config.policy.receive.maxBytes,
    receipt.sizeBytes
  );
  const imageBytes = await readBoundedRegularFile(
    cachedImagePath,
    maxImageBytes,
    'V5 exchange cached artifact',
    'V5 exchange artifact size mismatch.'
  );
  if (imageBytes.length !== receipt.sizeBytes)
    throw new Error(
      `V5 exchange artifact size mismatch. Expected ${receipt.sizeBytes} bytes, got ${imageBytes.length} bytes.`
    );
  const actualSha256 = createHash('sha256').update(imageBytes).digest('hex');
  if (actualSha256 !== receipt.sha256)
    throw new Error(
      `V5 exchange artifact digest mismatch. Expected ${receipt.sha256}, got ${actualSha256}.`
    );
  const described = describeKnowledgeExchangeArtifactV1(imageBytes);
  if (described.stateRoot !== receipt.stateRoot)
    throw new Error(
      `V5 exchange image state root mismatch. Expected ${receipt.stateRoot}, got ${described.stateRoot}.`
    );
  if (!(await exists(storePath))) {
    // open() writes the received image only if the file is still missing once
    // it holds the store lock. If another writer created the store after the
    // check above, open() loads that store instead, so confirm it holds the
    // receipt's image before reporting it as created.
    const created = DurableKnowledgeImageStoreV5.open(storePath, imageBytes);
    try {
      if (created.stateRoot !== receipt.stateRoot)
        throw new Error(
          'V5 exchange adopt store was created by another writer; run adopt again.'
        );
      return {
        storePath,
        relation: 'created',
        stateRoot: created.stateRoot,
      };
    } finally {
      created.close();
    }
  }
  const localBytes = await readBoundedRegularFile(
    storePath,
    config.policy.receive.maxBytes,
    'V5 exchange target store',
    'V5 exchange target store exceeds receive maxBytes.'
  );
  const plan = compareKnowledgeSyncImagesV5(localBytes, imageBytes);
  if (plan.relation === 'equal') {
    return { storePath, relation: 'equal', stateRoot: plan.local.stateRoot };
  }
  if (plan.relation !== 'remote-ahead')
    throw new Error(
      `V5 exchange adopt refused a ${plan.relation} store. Local stateRoot ${plan.local.stateRoot} cannot fast-forward to ${receipt.stateRoot}.`
    );
  const store = DurableKnowledgeImageStoreV5.open(storePath);
  try {
    const snapshot = store.fastForward(imageBytes);
    return {
      storePath,
      relation: 'remote-ahead',
      stateRoot: snapshot.stateRoot,
    };
  } finally {
    store.close();
  }
}

async function readBoundedRegularFile(
  filePath: string,
  maxBytes: number,
  label: string,
  sizeErrorMessage: string
): Promise<Uint8Array> {
  const handle = await open(filePath, 'r');
  try {
    const info = await handle.stat();
    if (!info.isFile()) {
      throw new Error(`${label} must be a regular file.`);
    }
    if (info.size > maxBytes) {
      throw new Error(
        `${sizeErrorMessage} File is ${info.size} bytes (max ${maxBytes} bytes).`
      );
    }
    const chunks: Uint8Array[] = [];
    let total = 0;
    const chunkSize = Math.min(Math.max(maxBytes + 1, 1), 64 * 1024);
    const buffer = Buffer.allocUnsafe(chunkSize);
    while (true) {
      const remaining = maxBytes - total + 1;
      const toRead = Math.min(chunkSize, remaining);
      const { bytesRead } = await handle.read(buffer, 0, toRead, null);
      if (bytesRead === 0) break;
      total += bytesRead;
      if (total > maxBytes) {
        throw new Error(
          `${sizeErrorMessage} Read exceeded max ${maxBytes} bytes.`
        );
      }
      chunks.push(Uint8Array.from(buffer.subarray(0, bytesRead)));
    }
    const out = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return out;
  } finally {
    await handle.close();
  }
}

const ANSI_ESCAPE = /\x1b\[[0-9;]*[A-Za-z]/g;

function describeType(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

function shownToken(value: unknown): string {
  if (typeof value === 'number') {
    return Object.is(value, -0) ? '-0' : String(value);
  }
  if (typeof value === 'boolean') {
    return String(value);
  }
  if (typeof value !== 'string') {
    return describeType(value);
  }
  const cleaned = value
    .replace(ANSI_ESCAPE, '')
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')
    .trim();
  const shown =
    cleaned.length === 0
      ? '(unprintable)'
      : cleaned.length > 80
        ? `${cleaned.slice(0, 80)}...`
        : cleaned;
  return JSON.stringify(shown);
}

function nonEmptyStringReason(value: unknown): string {
  if (typeof value !== 'string') return `Got ${describeType(value)}.`;
  if (value.includes('\0')) return 'Must not contain NUL bytes.';
  return 'Must not be blank.';
}

function ownProp(record: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

async function exists(filePath: string): Promise<boolean> {
  try {
    await stat(filePath);
    return true;
  } catch (error) {
    if (
      error &&
      typeof error === 'object' &&
      'code' in error &&
      (error as { code?: string }).code === 'ENOENT'
    )
      return false;
    throw error;
  }
}
