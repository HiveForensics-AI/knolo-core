import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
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
  if (config.policy.adopt !== 'allow')
    throw new Error('V5 exchange adopt is deny.');
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new Error('V5 exchange adopt input must be an object.');
  const rec = input as Record<string, unknown>;
  const rawStorePath = ownProp(rec, 'storePath');
  if (
    typeof rawStorePath !== 'string' ||
    !rawStorePath.trim() ||
    rawStorePath.includes('\0')
  )
    throw new Error('V5 exchange adopt storePath must be a non-empty string.');
  const rawNow = ownProp(rec, 'now');
  if (
    rawNow !== undefined &&
    (typeof rawNow !== 'number' ||
      !Number.isSafeInteger(rawNow) ||
      Object.is(rawNow, -0) ||
      rawNow < 0)
  )
    throw new Error(
      'V5 exchange adopt now must be a non-negative safe integer.'
    );
  const rawHomeDir = ownProp(rec, 'homeDir');
  const receiptId = ownProp(rec, 'receiptId') as string;
  const homeDir =
    rawHomeDir === undefined ? knoloHome() : (rawHomeDir as string);
  const storePath = path.resolve(rawStorePath);
  const receiptFile = receiptPath(homeDir, receiptId);
  const receiptInfo = await stat(receiptFile);
  if (!receiptInfo.isFile())
    throw new Error('V5 exchange receipt must be a regular file.');
  if (receiptInfo.size > KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1) {
    throw new Error('V5 exchange receipt exceeds wire size limit.');
  }
  const receipt = decodeKnowledgeExchangeReceiptV1(
    new Uint8Array(await readFile(receiptFile))
  );
  if (receipt.receiptId !== receiptId)
    throw new Error('V5 exchange receipt id mismatch.');
  if (receipt.role !== 'recipient')
    throw new Error('V5 exchange adopt requires a recipient receipt.');
  if (receipt.decision !== 'accept')
    throw new Error('V5 exchange adopt requires an accepted receipt.');
  if (receipt.verification !== 'verified')
    throw new Error('V5 exchange adopt requires a verified receipt.');
  if (receipt.recipient !== config.identity.principal)
    throw new Error('V5 exchange adopt receipt recipient mismatch.');
  if (!config.policy.receive.senders.includes(receipt.sender))
    throw new Error('V5 exchange adopt sender is not allowed by policy.');
  if (receipt.sizeBytes > config.policy.receive.maxBytes)
    throw new Error('V5 exchange adopt artifact exceeds receive maxBytes.');
  const identity = await loadExchangeIdentity(config);
  await verifyExchangeReceiptSignature(
    receipt,
    identity.keyring,
    rawNow ?? Date.now()
  );
  const cachedImagePath = contentCachePath(homeDir, receipt.sha256);
  const cachedInfo = await stat(cachedImagePath);
  if (!cachedInfo.isFile())
    throw new Error('V5 exchange cached artifact must be a regular file.');
  if (
    cachedInfo.size > config.policy.receive.maxBytes ||
    cachedInfo.size !== receipt.sizeBytes
  ) {
    throw new Error('V5 exchange artifact size mismatch.');
  }
  const imageBytes = new Uint8Array(await readFile(cachedImagePath));
  if (imageBytes.length !== receipt.sizeBytes)
    throw new Error('V5 exchange artifact size mismatch.');
  if (createHash('sha256').update(imageBytes).digest('hex') !== receipt.sha256)
    throw new Error('V5 exchange artifact digest mismatch.');
  const described = describeKnowledgeExchangeArtifactV1(imageBytes);
  if (described.stateRoot !== receipt.stateRoot)
    throw new Error('V5 exchange image state root mismatch.');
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
  const localBytes = new Uint8Array(await readFile(storePath));
  const plan = compareKnowledgeSyncImagesV5(localBytes, imageBytes);
  if (plan.relation === 'equal') {
    return { storePath, relation: 'equal', stateRoot: plan.local.stateRoot };
  }
  if (plan.relation !== 'remote-ahead')
    throw new Error(`V5 exchange adopt refused a ${plan.relation} store.`);
  const store = DurableKnowledgeImageStoreV5.open(storePath);
  try {
    // Re-evaluate the sync relation under the store lock so a concurrent
    // writer updating storePath after the unlocked read above is observed
    // consistently (returning equal or refusing with the adopt error).
    const lockedPlan = store.syncPlan(imageBytes);
    if (lockedPlan.relation === 'equal') {
      return {
        storePath,
        relation: 'equal',
        stateRoot: lockedPlan.local.stateRoot,
      };
    }
    if (lockedPlan.relation !== 'remote-ahead') {
      throw new Error(
        `V5 exchange adopt refused a ${lockedPlan.relation} store.`
      );
    }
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
