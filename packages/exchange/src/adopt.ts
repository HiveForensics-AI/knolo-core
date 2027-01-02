import { createHash } from 'node:crypto';
import { open, stat } from 'node:fs/promises';
import * as path from 'node:path';
import { types } from 'node:util';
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

const ANSI_ESCAPE = /\x1b\[[0-9;]*[A-Za-z]/g;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const WEAKREF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const URL_HREF =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const URL_SEARCH_PARAMS_HAS =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;
const SENTINEL_OBJ: object = {};
type DomExceptionCtor = {
  new (message?: string): object;
  readonly prototype: object;
};
const WELL_KNOWN_SYMBOLS: ReadonlySet<symbol> = new Set(
  Object.getOwnPropertyNames(Symbol)
    .map((key) => (Symbol as unknown as Record<string, unknown>)[key])
    .filter((sym): sym is symbol => typeof sym === 'symbol')
);
const DOM_EXCEPTION_CTOR = (globalThis as { DOMException?: DomExceptionCtor })
  .DOMException;
const DOM_EXCEPTION_GETTER: (() => unknown) | undefined = (() => {
  if (typeof DOM_EXCEPTION_CTOR !== 'function') return undefined;
  let probeObj: object;
  try {
    probeObj = Object.setPrototypeOf(
      new DOM_EXCEPTION_CTOR(''),
      null
    ) as object;
  } catch {
    return undefined;
  }
  for (const prop of ['name', 'message', 'code'] as const) {
    const getter = Object.getOwnPropertyDescriptor(
      DOM_EXCEPTION_CTOR.prototype,
      prop
    )?.get;
    if (typeof getter !== 'function') continue;
    let threwOnPlain = false;
    try {
      REFLECT_APPLY(getter, {}, []);
    } catch {
      threwOnPlain = true;
    }
    if (!threwOnPlain) continue;
    try {
      REFLECT_APPLY(getter, probeObj, []);
      return getter;
    } catch {
      // try next property
    }
  }
  return undefined;
})();
const DOM_EXCEPTION_BRAND_SYMBOLS: readonly symbol[] = (() => {
  if (typeof DOM_EXCEPTION_CTOR !== 'function') return [];
  try {
    return Object.getOwnPropertySymbols(new DOM_EXCEPTION_CTOR('')).filter(
      (sym) => !WELL_KNOWN_SYMBOLS.has(sym)
    );
  } catch {
    return [];
  }
})();

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return IS_ARRAY(value);
  } catch {
    return false;
  }
}

function hasBuiltinBrand(value: object): boolean {
  if (
    types.isNativeError(value) ||
    types.isDate(value) ||
    types.isMap(value) ||
    types.isSet(value) ||
    types.isRegExp(value) ||
    types.isPromise(value) ||
    types.isWeakMap(value) ||
    types.isWeakSet(value) ||
    types.isBoxedPrimitive(value) ||
    types.isArrayBuffer(value) ||
    types.isSharedArrayBuffer(value) ||
    types.isDataView(value) ||
    types.isTypedArray(value) ||
    types.isArgumentsObject(value) ||
    types.isGeneratorObject(value) ||
    types.isMapIterator(value) ||
    types.isSetIterator(value) ||
    types.isModuleNamespaceObject(value)
  ) {
    return true;
  }
  if (WEAKREF_DEREF) {
    try {
      REFLECT_APPLY(WEAKREF_DEREF, value, []);
      return true;
    } catch {
      // not a WeakRef
    }
  }
  if (FINALIZATION_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_UNREGISTER, value, [SENTINEL_OBJ]);
      return true;
    } catch {
      // not a FinalizationRegistry
    }
  }
  if (URL_HREF) {
    try {
      REFLECT_APPLY(URL_HREF, value, []);
      return true;
    } catch {
      // not a URL
    }
  }
  if (URL_SEARCH_PARAMS_HAS) {
    try {
      REFLECT_APPLY(URL_SEARCH_PARAMS_HAS, value, ['k']);
      return true;
    } catch {
      // not a URLSearchParams
    }
  }
  if (DOM_EXCEPTION_GETTER) {
    try {
      REFLECT_APPLY(DOM_EXCEPTION_GETTER, value, []);
      return true;
    } catch {
      // not a DOMException
    }
  }
  for (let i = 0; i < DOM_EXCEPTION_BRAND_SYMBOLS.length; i += 1) {
    try {
      if (REFLECT_APPLY(HAS_OWN, value, [DOM_EXCEPTION_BRAND_SYMBOLS[i]])) {
        return true;
      }
    } catch {
      return true;
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (IS_ARRAY(value)) return false;
    if (hasBuiltinBrand(value)) return false;
    const proto = OBJ_GET_PROTO(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function isInheritedPlainWrapperMissingOwnStorePath(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  try {
    if (IS_ARRAY(value) || hasBuiltinBrand(value)) return false;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (REFLECT_APPLY(HAS_OWN, value, ['storePath'])) return false;
    const proto = OBJ_GET_PROTO(value);
    if (!proto || typeof proto !== 'object') return false;
    if (OBJ_GET_PROTO(proto) !== Object.prototype) return false;
    if (
      REFLECT_APPLY(HAS_OWN, proto, ['constructor']) ||
      REFLECT_APPLY(HAS_OWN, proto, [Symbol.toStringTag]) ||
      hasBuiltinBrand(proto)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function describeType(value: unknown): string {
  if (value === null) return 'null';
  if (isArraySafe(value)) return 'array';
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
  try {
    return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
  } catch {
    throw new Error(`V5 exchange adopt ${key} could not be read.`);
  }
}

function snapshotSenders(value: unknown): Set<string> {
  if (!isArraySafe(value)) {
    throw new Error('V5 exchange adopt receive senders must be an array.');
  }
  let len: number;
  try {
    len = value.length;
  } catch {
    throw new Error('V5 exchange adopt receive senders must be an array.');
  }
  if (!Number.isSafeInteger(len) || len < 0 || Object.is(len, -0)) {
    throw new Error('V5 exchange adopt receive senders must be an array.');
  }
  const allowedSenders = new Set<string>();
  for (let i = 0; i < len; i += 1) {
    let present: boolean;
    let sender: unknown;
    try {
      present = Boolean(REFLECT_APPLY(HAS_OWN, value, [i]));
      sender = present ? value[i] : undefined;
    } catch {
      throw new Error(
        'V5 exchange adopt receive senders must contain strings.'
      );
    }
    if (!present || typeof sender !== 'string') {
      throw new Error(
        'V5 exchange adopt receive senders must contain strings.'
      );
    }
    allowedSenders.add(sender);
  }
  let endLen: number;
  try {
    endLen = value.length;
  } catch {
    throw new Error('V5 exchange adopt receive senders must be an array.');
  }
  if (!Object.is(endLen, len)) {
    throw new Error('V5 exchange adopt receive senders must be an array.');
  }
  return allowedSenders;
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
    throw new Error(
      `V5 exchange adopt config must be an object. Got ${describeType(config)}.`
    );
  const policy = ownProp(config, 'policy');
  if (!isPlainRecord(policy)) {
    throw new Error(
      `V5 exchange adopt is deny. config.policy must be an object, got ${describeType(policy)}.`
    );
  }
  const adoptPolicy = ownProp(policy, 'adopt');
  if (adoptPolicy !== 'allow') {
    throw new Error(
      `V5 exchange adopt is deny. config.policy.adopt must be "allow", got ${shownToken(adoptPolicy)}.`
    );
  }
  if (!isPlainRecord(input)) {
    if (isInheritedPlainWrapperMissingOwnStorePath(input)) {
      throw new Error(
        `V5 exchange adopt input must be a plain object with an own storePath. Got ${describeType(input)}.`
      );
    }
    throw new Error(
      `V5 exchange adopt input must be an object. Got ${describeType(input)}.`
    );
  }
  const rec = input;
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
  const receivePolicy = ownProp(policy, 'receive');
  if (!isPlainRecord(receivePolicy)) {
    throw new Error(
      `V5 exchange adopt receive policy must be an object. Got ${describeType(receivePolicy)}.`
    );
  }
  const allowedSenders = snapshotSenders(ownProp(receivePolicy, 'senders'));
  const maxBytes = ownProp(receivePolicy, 'maxBytes');
  if (
    typeof maxBytes !== 'number' ||
    !Number.isSafeInteger(maxBytes) ||
    Object.is(maxBytes, -0) ||
    maxBytes < 1
  ) {
    throw new Error(
      `V5 exchange adopt receive maxBytes must be a positive safe integer. Got ${shownToken(maxBytes)}.`
    );
  }
  const identityCfg = ownProp(config, 'identity');
  if (!isPlainRecord(identityCfg)) {
    throw new Error(
      `V5 exchange adopt identity config must be an object. Got ${describeType(identityCfg)}.`
    );
  }
  const principal = ownProp(identityCfg, 'principal');
  if (typeof principal !== 'string' || !principal.trim()) {
    throw new Error(
      `V5 exchange adopt identity principal must be a non-empty string. ${nonEmptyStringReason(principal)}`
    );
  }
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
  if (receipt.recipient !== principal)
    throw new Error(
      `V5 exchange adopt receipt recipient mismatch. Expected ${shownToken(principal)}, got ${shownToken(receipt.recipient)}.`
    );
  if (!allowedSenders.has(receipt.sender))
    throw new Error(
      `V5 exchange adopt sender is not allowed by policy. Sender ${shownToken(receipt.sender)} is not in policy.receive.senders.`
    );
  if (receipt.sizeBytes > maxBytes)
    throw new Error(
      `V5 exchange adopt artifact exceeds receive maxBytes. receipt.sizeBytes (${receipt.sizeBytes}) exceeds policy.receive.maxBytes (${maxBytes}).`
    );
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
    maxBytes,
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
        `V5 exchange adopt refused a ${lockedPlan.relation} store. Local stateRoot ${lockedPlan.local.stateRoot} cannot fast-forward to ${receipt.stateRoot}.`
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
      throw new Error(
        `${sizeErrorMessage} File is ${info.size} bytes (max ${maxBytes} bytes).`
      );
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
