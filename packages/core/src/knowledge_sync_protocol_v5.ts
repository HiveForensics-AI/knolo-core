import {
  canonicalCbor,
  digestBytes,
  digestDomain,
  type CborValue,
  type Digest,
} from './knowledge_image_v5.js';
import {
  syncSummaryRootV1,
  type KnowledgeSyncRelationV1,
  type KnowledgeSyncSummaryV1,
} from './knowledge_sync_v5.js';
import type { Ed25519AuthorityKeyringV1 } from './knowledge_crypto_v5.js';

export type KnowledgeSyncRequestV1 = {
  version: 1;
  kind: 'sync-request';
  requestId: Digest;
  sender: string;
  summary: KnowledgeSyncSummaryV1;
  wantObjectIds: Digest[];
  wantEventIds: Digest[];
  algorithm: string;
  keyId?: string;
  keyringRoot?: Digest;
  nonce: Uint8Array;
  issuedAt: number;
  expiresAt: number;
  signature: Uint8Array;
};

export type KnowledgeSyncResponseV1 = {
  version: 1;
  kind: 'sync-response';
  requestRoot: Digest;
  responder: string;
  summary: KnowledgeSyncSummaryV1;
  relation: KnowledgeSyncRelationV1;
  objectIds: Digest[];
  eventIds: Digest[];
  algorithm: string;
  keyId?: string;
  keyringRoot?: Digest;
  issuedAt: number;
  expiresAt: number;
  signature: Uint8Array;
};

export type KnowledgeSyncMessageVerificationOptionsV1 = {
  now: number;
  resolveKey: (principal: string, algorithm: string, keyId?: string) => Uint8Array | undefined;
  verifySignature: (algorithm: string, key: Uint8Array, message: Uint8Array, signature: Uint8Array) => boolean;
  expectedKeyringRoot?: Digest;
};

export type KnowledgeSyncMessageAsyncVerificationOptionsV1 = Omit<KnowledgeSyncMessageVerificationOptionsV1, 'verifySignature'> & {
  verifySignature: (algorithm: string, key: Uint8Array, message: Uint8Array, signature: Uint8Array) => boolean | Promise<boolean>;
};

export function createKnowledgeSyncRequestV1(input: Omit<KnowledgeSyncRequestV1, 'requestId' | 'signature'>): KnowledgeSyncRequestV1 {
  const requestBody = { ...input, signature: new Uint8Array(), requestId: '' };
  validateRequest(requestBody, false, false);
  const requestId = digestDomain('sync-request-id', canonicalCbor({
    expiresAt: input.expiresAt,
    issuedAt: input.issuedAt,
    nonce: input.nonce,
    sender: input.sender,
    summaryRoot: input.summary.summaryRoot,
    wantEventIds: input.wantEventIds,
    wantObjectIds: input.wantObjectIds,
    version: 1,
  } as unknown as CborValue));
  return { ...requestBody, requestId, signature: new Uint8Array() };
}

export function createKnowledgeSyncResponseV1(input: Omit<KnowledgeSyncResponseV1, 'requestRoot' | 'signature'> & { request: KnowledgeSyncRequestV1 }): KnowledgeSyncResponseV1 {
  const response = { ...input, requestRoot: syncRequestRootV1(input.request), signature: new Uint8Array() };
  delete (response as { request?: KnowledgeSyncRequestV1 }).request;
  validateResponse(response, false);
  return response;
}

export function syncRequestPayloadV1(request: KnowledgeSyncRequestV1): Uint8Array {
  validateRequest(request, false, true);
  return canonicalCbor({
    algorithm: request.algorithm,
    expiresAt: request.expiresAt,
    issuedAt: request.issuedAt,
    keyringRoot: ownField(request, 'keyringRoot') ?? null,
    keyId: ownField(request, 'keyId') ?? null,
    kind: request.kind,
    nonce: request.nonce,
    requestId: request.requestId,
    sender: request.sender,
    summary: request.summary.summaryRoot,
    version: request.version,
    wantEventIds: request.wantEventIds,
    wantObjectIds: request.wantObjectIds,
  } as unknown as CborValue);
}

export function syncResponsePayloadV1(response: KnowledgeSyncResponseV1): Uint8Array {
  validateResponse(response, false);
  return canonicalCbor({
    algorithm: response.algorithm,
    eventIds: response.eventIds,
    expiresAt: response.expiresAt,
    issuedAt: response.issuedAt,
    keyringRoot: ownField(response, 'keyringRoot') ?? null,
    keyId: ownField(response, 'keyId') ?? null,
    kind: response.kind,
    objectIds: response.objectIds,
    relation: response.relation,
    requestRoot: response.requestRoot,
    responder: response.responder,
    summary: response.summary.summaryRoot,
    version: response.version,
  } as unknown as CborValue);
}

export function syncRequestRootV1(request: KnowledgeSyncRequestV1): Digest {
  return digestDomain('sync-request', canonicalCbor({ payload: syncRequestPayloadV1(request), signature: request.signature } as unknown as CborValue));
}

export function syncResponseRootV1(response: KnowledgeSyncResponseV1): Digest {
  return digestDomain('sync-response', canonicalCbor({ payload: syncResponsePayloadV1(response), signature: response.signature } as unknown as CborValue));
}

export function verifyKnowledgeSyncRequestV5(request: KnowledgeSyncRequestV1, options: KnowledgeSyncMessageVerificationOptionsV1): void {
  if (!isPlainObject(options)) throw new Error('V5 sync verification options must be an object.');
  validateRequest(request, true, true);
  validateMessageTime(request.issuedAt, request.expiresAt, ownField(options, 'now') as number);
  if (ownField(request, 'keyringRoot') !== ownField(options, 'expectedKeyringRoot')) throw new Error('V5 sync request keyring root mismatch.');
  const resolveKey = ownField(options, 'resolveKey');
  const verifySignature = ownField(options, 'verifySignature');
  if (typeof resolveKey !== 'function' || typeof verifySignature !== 'function') throw new Error('V5 sync request signature verification failed.');
  const key = resolveKey(request.sender, request.algorithm, ownField(request, 'keyId'));
  if (!(key instanceof Uint8Array) || key.length === 0) throw new Error('V5 sync request signature verification failed.');
  const verified = verifySignature(request.algorithm, key, syncRequestPayloadV1(request), request.signature);
  if (verified !== true) throw new Error('V5 sync request signature verification failed.');
}

export async function verifyKnowledgeSyncRequestV5Async(request: KnowledgeSyncRequestV1, options: KnowledgeSyncMessageAsyncVerificationOptionsV1): Promise<void> {
  if (!isPlainObject(options)) throw new Error('V5 sync verification options must be an object.');
  validateRequest(request, true, true);
  validateMessageTime(request.issuedAt, request.expiresAt, ownField(options, 'now') as number);
  if (ownField(request, 'keyringRoot') !== ownField(options, 'expectedKeyringRoot')) throw new Error('V5 sync request keyring root mismatch.');
  const resolveKey = ownField(options, 'resolveKey');
  const verifySignature = ownField(options, 'verifySignature');
  if (typeof resolveKey !== 'function' || typeof verifySignature !== 'function') throw new Error('V5 sync request signature verification failed.');
  const key = resolveKey(request.sender, request.algorithm, ownField(request, 'keyId'));
  if (!(key instanceof Uint8Array) || key.length === 0) throw new Error('V5 sync request signature verification failed.');
  const verified = await verifySignature(request.algorithm, key, syncRequestPayloadV1(request), request.signature);
  if (verified !== true) throw new Error('V5 sync request signature verification failed.');
}

export function verifyKnowledgeSyncResponseV5(request: KnowledgeSyncRequestV1, response: KnowledgeSyncResponseV1, options: KnowledgeSyncMessageVerificationOptionsV1): void {
  if (!isPlainObject(options)) throw new Error('V5 sync verification options must be an object.');
  validateResponse(response, true);
  validateMessageTime(response.issuedAt, response.expiresAt, ownField(options, 'now') as number);
  if (response.requestRoot !== syncRequestRootV1(request)) throw new Error('V5 sync response request binding mismatch.');
  const responseKeyringRoot = ownField(response, 'keyringRoot');
  if (responseKeyringRoot !== ownField(request, 'keyringRoot')) throw new Error('V5 sync response keyring root mismatch.');
  if (responseKeyringRoot !== ownField(options, 'expectedKeyringRoot')) throw new Error('V5 sync response keyring root mismatch.');
  const resolveKey = ownField(options, 'resolveKey');
  const verifySignature = ownField(options, 'verifySignature');
  if (typeof resolveKey !== 'function' || typeof verifySignature !== 'function') throw new Error('V5 sync response signature verification failed.');
  const key = resolveKey(response.responder, response.algorithm, ownField(response, 'keyId'));
  if (!(key instanceof Uint8Array) || key.length === 0) throw new Error('V5 sync response signature verification failed.');
  const verified = verifySignature(response.algorithm, key, syncResponsePayloadV1(response), response.signature);
  if (verified !== true) throw new Error('V5 sync response signature verification failed.');
}

export async function verifyKnowledgeSyncResponseV5Async(request: KnowledgeSyncRequestV1, response: KnowledgeSyncResponseV1, options: KnowledgeSyncMessageAsyncVerificationOptionsV1): Promise<void> {
  if (!isPlainObject(options)) throw new Error('V5 sync verification options must be an object.');
  validateResponse(response, true);
  validateMessageTime(response.issuedAt, response.expiresAt, ownField(options, 'now') as number);
  if (response.requestRoot !== syncRequestRootV1(request)) throw new Error('V5 sync response request binding mismatch.');
  const responseKeyringRoot = ownField(response, 'keyringRoot');
  if (responseKeyringRoot !== ownField(request, 'keyringRoot')) throw new Error('V5 sync response keyring root mismatch.');
  if (responseKeyringRoot !== ownField(options, 'expectedKeyringRoot')) throw new Error('V5 sync response keyring root mismatch.');
  const resolveKey = ownField(options, 'resolveKey');
  const verifySignature = ownField(options, 'verifySignature');
  if (typeof resolveKey !== 'function' || typeof verifySignature !== 'function') throw new Error('V5 sync response signature verification failed.');
  const key = resolveKey(response.responder, response.algorithm, ownField(response, 'keyId'));
  if (!(key instanceof Uint8Array) || key.length === 0) throw new Error('V5 sync response signature verification failed.');
  const verified = await verifySignature(response.algorithm, key, syncResponsePayloadV1(response), response.signature);
  if (verified !== true) throw new Error('V5 sync response signature verification failed.');
}

function hasOwn(value: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function ownField<T extends object, K extends keyof T>(value: T, key: K): T[K] | undefined {
  return hasOwn(value, String(key)) ? value[key] : undefined;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isNonNegativeSafeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && !Object.is(value, -0);
}

function validateRequest(request: KnowledgeSyncRequestV1, requireSignature: boolean, requireRequestId: boolean): void {
  if (!isPlainObject(request)) throw new Error('Malformed V5 sync request.');
  const version = ownField(request, 'version');
  const kind = ownField(request, 'kind');
  const requestId = ownField(request, 'requestId');
  const sender = ownField(request, 'sender');
  const algorithm = ownField(request, 'algorithm');
  const keyId = ownField(request, 'keyId');
  const nonce = ownField(request, 'nonce');
  const signature = ownField(request, 'signature');
  const summary = ownField(request, 'summary');
  const wantObjectIds = ownField(request, 'wantObjectIds');
  const wantEventIds = ownField(request, 'wantEventIds');
  const issuedAt = ownField(request, 'issuedAt');
  const expiresAt = ownField(request, 'expiresAt');
  const keyringRoot = ownField(request, 'keyringRoot');
  if (version !== 1 || kind !== 'sync-request' || (requireRequestId && (typeof requestId !== 'string' || !requestId)) || typeof sender !== 'string' || !sender || typeof algorithm !== 'string' || !algorithm || (keyId !== undefined && (typeof keyId !== 'string' || !keyId)) || !(nonce instanceof Uint8Array) || nonce.length === 0 || nonce.length > 64 || (requireSignature && (!(signature instanceof Uint8Array) || signature.length === 0))) throw new Error('Malformed V5 sync request.');
  validateSummary(summary as KnowledgeSyncSummaryV1);
  if (requireRequestId) validateDigest(requestId as Digest);
  if (requireRequestId && requestId !== expectedRequestId(request)) throw new Error('V5 sync request ID mismatch.');
  validateIds(wantObjectIds as Digest[]);
  validateIds(wantEventIds as Digest[]);
  validateWindow(issuedAt as number, expiresAt as number);
  if (keyringRoot !== undefined) validateDigest(keyringRoot as Digest);
}

function validateResponse(response: KnowledgeSyncResponseV1, requireSignature: boolean): void {
  if (!isPlainObject(response)) throw new Error('Malformed V5 sync response.');
  const version = ownField(response, 'version');
  const kind = ownField(response, 'kind');
  const requestRoot = ownField(response, 'requestRoot');
  const responder = ownField(response, 'responder');
  const algorithm = ownField(response, 'algorithm');
  const relation = ownField(response, 'relation');
  const keyId = ownField(response, 'keyId');
  const signature = ownField(response, 'signature');
  const summary = ownField(response, 'summary');
  const objectIds = ownField(response, 'objectIds');
  const eventIds = ownField(response, 'eventIds');
  const issuedAt = ownField(response, 'issuedAt');
  const expiresAt = ownField(response, 'expiresAt');
  const keyringRoot = ownField(response, 'keyringRoot');
  if (version !== 1 || kind !== 'sync-response' || typeof requestRoot !== 'string' || !requestRoot || typeof responder !== 'string' || !responder || typeof algorithm !== 'string' || !algorithm || typeof relation !== 'string' || !['equal', 'local-ahead', 'remote-ahead', 'diverged'].includes(relation) || (keyId !== undefined && (typeof keyId !== 'string' || !keyId)) || (requireSignature && (!(signature instanceof Uint8Array) || signature.length === 0))) throw new Error('Malformed V5 sync response.');
  validateSummary(summary as KnowledgeSyncSummaryV1);
  validateDigest(requestRoot as Digest);
  validateIds(objectIds as Digest[]);
  validateIds(eventIds as Digest[]);
  validateWindow(issuedAt as number, expiresAt as number);
  if (keyringRoot !== undefined) validateDigest(keyringRoot as Digest);
}

function validateSummary(summary: KnowledgeSyncSummaryV1): void {
  if (!isPlainObject(summary)) throw new Error('Malformed V5 sync summary.');
  const version = ownField(summary, 'version');
  const sequence = ownField(summary, 'sequence');
  const parents = ownField(summary, 'parents');
  const stateRoot = ownField(summary, 'stateRoot');
  const commitDigest = ownField(summary, 'commitDigest');
  const objectRoot = ownField(summary, 'objectRoot');
  const eventRoot = ownField(summary, 'eventRoot');
  const summaryRoot = ownField(summary, 'summaryRoot');
  const keyringRoot = ownField(summary, 'keyringRoot');
  if (version !== 1 || !isNonNegativeSafeInt(sequence) || sequence < 1 || !Array.isArray(parents)) throw new Error('Malformed V5 sync summary.');
  try {
    validateDigest(stateRoot as Digest);
    validateDigest(commitDigest as Digest);
    validateDigest(objectRoot as Digest);
    validateDigest(eventRoot as Digest);
    validateDigest(summaryRoot as Digest);
    if (keyringRoot !== undefined) validateDigest(keyringRoot as Digest);
    const seenParents = new Set<string>();
    for (let index = 0; index < parents.length; index += 1) {
      if (!hasOwn(parents, String(index))) throw new Error('Sparse V5 sync summary parents.');
      const parent = parents[index];
      validateDigest(parent);
      if (seenParents.has(parent)) throw new Error('Duplicate V5 sync summary parent.');
      seenParents.add(parent);
    }
  } catch {
    throw new Error('Malformed V5 sync summary.');
  }
  if (syncSummaryRootV1(summary) !== summaryRoot) throw new Error('Malformed V5 sync summary.');
}
function validateIds(ids: Digest[]): void {
  if (!Array.isArray(ids)) throw new Error('Invalid V5 sync digest list.');
  for (let index = 0; index < ids.length; index += 1) {
    if (!hasOwn(ids, String(index))) throw new Error('Invalid V5 sync digest list.');
    try {
      validateDigest(ids[index]);
    } catch {
      throw new Error('Invalid V5 sync digest list.');
    }
    if (index > 0 && compareUtf8(ids[index - 1], ids[index]) >= 0) throw new Error('Invalid V5 sync digest list.');
  }
}
function validateDigest(digest: Digest): void {
  if (typeof digest !== 'string') throw new Error('Invalid V5 sync digest.');
  digestBytes(digest);
}
function expectedRequestId(request: KnowledgeSyncRequestV1): Digest {
  return digestDomain('sync-request-id', canonicalCbor({
    expiresAt: request.expiresAt,
    issuedAt: request.issuedAt,
    nonce: request.nonce,
    sender: request.sender,
    summaryRoot: request.summary.summaryRoot,
    wantEventIds: request.wantEventIds,
    wantObjectIds: request.wantObjectIds,
    version: 1,
  } as unknown as CborValue));
}
function validateWindow(issuedAt: number, expiresAt: number): void { if (!isNonNegativeSafeInt(issuedAt) || !isNonNegativeSafeInt(expiresAt) || issuedAt >= expiresAt) throw new Error('Invalid V5 sync message window.'); }
function validateMessageTime(issuedAt: number, expiresAt: number, now: number): void { if (!isNonNegativeSafeInt(now) || issuedAt > now || now >= expiresAt) throw new Error('V5 sync message is outside its validity window.'); }
function compareUtf8(left: string, right: string): number { const a = new TextEncoder().encode(left); const b = new TextEncoder().encode(right); for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i]; return a.length - b.length; }
