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

const HAS_OWN = Function.prototype.call.bind(Object.prototype.hasOwnProperty);
const OBJ_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_EXEC = RegExp.prototype.exec;
const MAP_SIZE_GET = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)!.get!;
const SET_SIZE_GET = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)!.get!;
const WEAKMAP_HAS = WeakMap.prototype.has;
const WEAKSET_HAS = WeakSet.prototype.has;
const WEAKREF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const FINALIZATION_SENTINEL = {};
const PROMISE_THEN = Promise.prototype.then;
const NOOP = (): void => {};
const ARRAY_IS_ARRAY = Array.isArray;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)!.get!;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)!.get!;
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)!.get!;
const IS_ERROR =
  typeof (Error as unknown as { isError?: (v: unknown) => boolean }).isError ===
  'function'
    ? (Error as unknown as { isError: (v: unknown) => boolean }).isError
    : null;

function safeIsArray(value: unknown): value is unknown[] {
  try {
    return ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
}

function hasBuiltinBrand(value: object): boolean {
  try {
    if (ARRAY_IS_ARRAY(value)) return true;
  } catch {
    return true;
  }
  if (IS_ERROR) {
    try {
      if (IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  try {
    DATE_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    REGEXP_EXEC.call(value, '');
    return true;
  } catch {}
  try {
    MAP_SIZE_GET.call(value);
    return true;
  } catch {}
  try {
    SET_SIZE_GET.call(value);
    return true;
  } catch {}
  try {
    WEAKMAP_HAS.call(value, value);
    return true;
  } catch {}
  try {
    WEAKSET_HAS.call(value, value);
    return true;
  } catch {}
  if (WEAKREF_DEREF) {
    try {
      WEAKREF_DEREF.call(value);
      return true;
    } catch {}
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, FINALIZATION_SENTINEL);
      return true;
    } catch {}
  }
  try {
    ARRAY_BUFFER_BYTE_LENGTH.call(value);
    return true;
  } catch {}
  try {
    DATA_VIEW_BYTE_LENGTH.call(value);
    return true;
  } catch {}
  try {
    if (TYPED_ARRAY_TO_STRING_TAG.call(value) !== undefined) return true;
  } catch {}
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return true;
  } catch {}
  try {
    if (OBJ_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  try {
    if (HAS_OWN(value, Symbol.toStringTag)) return false;
    let proto: unknown = Object.getPrototypeOf(value);
    while (proto !== null && proto !== Object.prototype) {
      if (
        HAS_OWN(proto, Symbol.toStringTag) ||
        HAS_OWN(proto, 'constructor')
      ) {
        const parent = Object.getPrototypeOf(proto);
        if (
          parent !== null ||
          HAS_OWN(proto, Symbol.toStringTag) ||
          typeof (proto as { constructor?: unknown }).constructor !==
            'function' ||
          (proto as { constructor: Function }).constructor.name !== 'Object'
        ) {
          return false;
        }
        break;
      }
      proto = Object.getPrototypeOf(proto);
    }
  } catch {
    return false;
  }
  if (hasBuiltinBrand(value)) return false;
  return true;
}

export async function adoptExchangeReceipt(
  config: ExchangeConfig,
  input: {
    receiptId: string;
    storePath: string;
    homeDir?: string;
    now?: number;
  }
): Promise<ExchangeAdoptResult> {
  if (!isPlainRecord(config))
    throw new Error('V5 exchange adopt config must be an object.');
  const policy = ownProp(config, 'policy');
  if (!isPlainRecord(policy) || ownProp(policy, 'adopt') !== 'allow') {
    throw new Error('V5 exchange adopt is deny.');
  }
  if (!isPlainRecord(input))
    throw new Error('V5 exchange adopt input must be an object.');
  const rec = input;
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
  if (
    rawHomeDir !== undefined &&
    (typeof rawHomeDir !== 'string' ||
      !rawHomeDir.trim() ||
      rawHomeDir.includes('\0'))
  )
    throw new Error('V5 exchange adopt homeDir must be a non-empty string.');
  const rawReceiptId = ownProp(rec, 'receiptId');
  if (
    typeof rawReceiptId !== 'string' ||
    !rawReceiptId.trim() ||
    rawReceiptId.includes('\0')
  )
    throw new Error('V5 exchange adopt receiptId must be a non-empty string.');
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
  const receivePolicy = ownProp(policy, 'receive');
  if (!isPlainRecord(receivePolicy)) {
    throw new Error('V5 exchange adopt receive policy must be an object.');
  }
  const rawSenders = ownProp(receivePolicy, 'senders');
  if (!safeIsArray(rawSenders)) {
    throw new Error('V5 exchange adopt receive senders must be an array.');
  }
  const allowedSenders = new Set<string>();
  for (let i = 0; i < rawSenders.length; i += 1) {
    const sender = HAS_OWN(rawSenders, i) ? rawSenders[i] : undefined;
    if (typeof sender !== 'string') {
      throw new Error(
        'V5 exchange adopt receive senders must contain strings.'
      );
    }
    allowedSenders.add(sender);
  }
  const maxBytes = ownProp(receivePolicy, 'maxBytes');
  if (
    typeof maxBytes !== 'number' ||
    !Number.isSafeInteger(maxBytes) ||
    Object.is(maxBytes, -0) ||
    maxBytes < 1
  ) {
    throw new Error(
      'V5 exchange adopt receive maxBytes must be a positive safe integer.'
    );
  }
  const identityCfg = ownProp(config, 'identity');
  if (!isPlainRecord(identityCfg)) {
    throw new Error('V5 exchange adopt identity config must be an object.');
  }
  const principal = ownProp(identityCfg, 'principal');
  if (typeof principal !== 'string' || !principal.trim()) {
    throw new Error(
      'V5 exchange adopt identity principal must be a non-empty string.'
    );
  }
  const receipt = decodeKnowledgeExchangeReceiptV1(receiptBytes);
  if (receipt.receiptId !== receiptId)
    throw new Error('V5 exchange receipt id mismatch.');
  if (receipt.role !== 'recipient')
    throw new Error('V5 exchange adopt requires a recipient receipt.');
  if (receipt.decision !== 'accept')
    throw new Error('V5 exchange adopt requires an accepted receipt.');
  if (receipt.verification !== 'verified')
    throw new Error('V5 exchange adopt requires a verified receipt.');
  if (receipt.recipient !== principal)
    throw new Error('V5 exchange adopt receipt recipient mismatch.');
  if (!allowedSenders.has(receipt.sender))
    throw new Error('V5 exchange adopt sender is not allowed by policy.');
  if (receipt.sizeBytes > maxBytes)
    throw new Error('V5 exchange adopt artifact exceeds receive maxBytes.');
  const identity = await loadExchangeIdentity(config);
  await verifyExchangeReceiptSignature(
    receipt,
    identity.keyring,
    rawNow ?? Date.now()
  );
  const cachedImagePath = contentCachePath(homeDir, receipt.sha256);
  const maxImageBytes = Math.min(maxBytes, receipt.sizeBytes);
  const imageBytes = await readBoundedRegularFile(
    cachedImagePath,
    maxImageBytes,
    'V5 exchange cached artifact',
    'V5 exchange artifact size mismatch.'
  );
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
  const localBytes = await readBoundedRegularFile(
    storePath,
    maxBytes,
    'V5 exchange target store',
    'V5 exchange target store exceeds receive maxBytes.'
  );
  const plan = compareKnowledgeSyncImagesV5(localBytes, imageBytes);
  if (plan.relation === 'equal') {
    return { storePath, relation: 'equal', stateRoot: plan.local.stateRoot };
  }
  if (plan.relation !== 'remote-ahead')
    throw new Error(`V5 exchange adopt refused a ${plan.relation} store.`);
  const store = DurableKnowledgeImageStoreV5.open(storePath);
  try {
    // Re-check sync relation under the store lock to close TOCTOU between the
    // pre-flight read above and fastForward().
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
      throw new Error(sizeErrorMessage);
    }
    const chunks: Uint8Array[] = [];
    let total = 0;
    const chunkSize = Math.min(Math.max(maxBytes + 1, 1), 64 * 1024);
    const buffer = Buffer.alloc(chunkSize);
    while (true) {
      const remaining = maxBytes - total + 1;
      const toRead = Math.min(chunkSize, remaining);
      const { bytesRead } = await handle.read(buffer, 0, toRead, null);
      if (bytesRead === 0) break;
      total += bytesRead;
      if (total > maxBytes) {
        throw new Error(sizeErrorMessage);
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
