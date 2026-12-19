import {
  canonicalCbor,
  digestBytes,
  digestDomain,
  type CborValue,
  type Digest,
} from './knowledge_image_v5.js';
import { verifyKnowledgeRunV1, type KnowledgeRunV1 } from './knowledge_run_v5.js';

export type KnowledgeRunAuthorityEnvelopeV1 = {
  version: 1;
  issuer: string;
  subject: string;
  runId: Digest;
  runRoot: Digest;
  imageStateRoot: Digest;
  keyringRoot?: Digest;
  issuedAt: number;
  expiresAt: number;
  algorithm: string;
  keyId?: string;
  signature: Uint8Array;
};

export type KnowledgeRunAuthorityVerificationV1 = {
  valid: true;
  envelopeRoot: Digest;
  issuer: string;
  subject: string;
  runId: Digest;
  runRoot: Digest;
  imageStateRoot: Digest;
  keyringRoot?: Digest;
};

export type KnowledgeRunAuthorityVerificationOptionsV1 = {
  now: number;
  resolveKey: (principal: string, algorithm: string, keyId?: string) => Uint8Array | undefined;
  verifySignature: (algorithm: string, key: Uint8Array, message: Uint8Array, signature: Uint8Array) => boolean;
  expectedKeyringRoot?: Digest;
};

export type KnowledgeRunAuthorityAsyncVerificationOptionsV1 = Omit<KnowledgeRunAuthorityVerificationOptionsV1, 'verifySignature'> & {
  verifySignature: (algorithm: string, key: Uint8Array, message: Uint8Array, signature: Uint8Array) => boolean | Promise<boolean>;
};

export function runAuthorityPayloadV1(envelope: KnowledgeRunAuthorityEnvelopeV1): Uint8Array {
  const keyId = ownField(envelope, 'keyId');
  const keyringRoot = ownField(envelope, 'keyringRoot');
  return canonicalCbor({ algorithm: envelope.algorithm, expiresAt: envelope.expiresAt, imageStateRoot: envelope.imageStateRoot, issuedAt: envelope.issuedAt, issuer: envelope.issuer, ...(keyId === undefined ? {} : { keyId }), ...(keyringRoot === undefined ? {} : { keyringRoot }), runId: envelope.runId, runRoot: envelope.runRoot, subject: envelope.subject, version: envelope.version } as unknown as CborValue);
}

export function runAuthorityRootV1(envelope: KnowledgeRunAuthorityEnvelopeV1): Digest {
  return digestDomain('run-authority-envelope', canonicalCbor({ payload: runAuthorityPayloadV1(envelope), signature: envelope.signature } as unknown as CborValue));
}

export function verifyKnowledgeRunAuthorityV5(run: KnowledgeRunV1, envelope: KnowledgeRunAuthorityEnvelopeV1, options: KnowledgeRunAuthorityVerificationOptionsV1): KnowledgeRunAuthorityVerificationV1 {
  verifyKnowledgeRunV1(run);
  validateEnvelope(envelope, options.now);
  assertBinding(run, envelope, options.expectedKeyringRoot);
  const key = options.resolveKey(envelope.issuer, envelope.algorithm, ownField(envelope, 'keyId'));
  if (!(key instanceof Uint8Array) || key.length === 0) throw new Error('V5 run authority signature verification failed.');
  const verified = options.verifySignature(envelope.algorithm, key, runAuthorityPayloadV1(envelope), envelope.signature);
  if (verified !== true) throw new Error('V5 run authority signature verification failed.');
  return result(envelope);
}

export async function verifyKnowledgeRunAuthorityV5Async(run: KnowledgeRunV1, envelope: KnowledgeRunAuthorityEnvelopeV1, options: KnowledgeRunAuthorityAsyncVerificationOptionsV1): Promise<KnowledgeRunAuthorityVerificationV1> {
  verifyKnowledgeRunV1(run);
  validateEnvelope(envelope, options.now);
  assertBinding(run, envelope, options.expectedKeyringRoot);
  const key = options.resolveKey(envelope.issuer, envelope.algorithm, ownField(envelope, 'keyId'));
  if (!(key instanceof Uint8Array) || key.length === 0) throw new Error('V5 run authority signature verification failed.');
  const payload = runAuthorityPayloadV1(envelope);
  const verifiedResult = result(envelope);
  const verified = await options.verifySignature(envelope.algorithm, key, payload, envelope.signature);
  if (verified !== true) throw new Error('V5 run authority signature verification failed.');
  return verifiedResult;
}

function hasOwn(value: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function ownField<T extends object, K extends keyof T>(value: T, key: K): T[K] | undefined {
  return hasOwn(value, String(key)) ? value[key] : undefined;
}

function isNonNegativeSafeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && !Object.is(value, -0);
}

function validateEnvelope(envelope: KnowledgeRunAuthorityEnvelopeV1, now: number): void {
  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) throw new Error('Malformed or expired V5 run authority envelope.');
  const version = ownField(envelope, 'version');
  const issuer = ownField(envelope, 'issuer');
  const subject = ownField(envelope, 'subject');
  const algorithm = ownField(envelope, 'algorithm');
  const runId = ownField(envelope, 'runId');
  const runRoot = ownField(envelope, 'runRoot');
  const imageStateRoot = ownField(envelope, 'imageStateRoot');
  const keyringRoot = ownField(envelope, 'keyringRoot');
  const keyId = ownField(envelope, 'keyId');
  const signature = ownField(envelope, 'signature');
  const issuedAt = ownField(envelope, 'issuedAt');
  const expiresAt = ownField(envelope, 'expiresAt');
  if (version !== 1 || typeof issuer !== 'string' || !issuer || typeof subject !== 'string' || !subject || typeof algorithm !== 'string' || !algorithm || !isDigest(runId) || !isDigest(runRoot) || !isDigest(imageStateRoot) || (keyringRoot !== undefined && !isDigest(keyringRoot)) || (keyId !== undefined && (typeof keyId !== 'string' || !keyId)) || !(signature instanceof Uint8Array) || signature.length === 0 || !isNonNegativeSafeInt(now) || !isNonNegativeSafeInt(issuedAt) || !isNonNegativeSafeInt(expiresAt) || issuedAt > now || now >= expiresAt) throw new Error('Malformed or expired V5 run authority envelope.');
}

function assertBinding(run: KnowledgeRunV1, envelope: KnowledgeRunAuthorityEnvelopeV1, expectedKeyringRoot?: Digest): void {
  if (envelope.runId !== run.runId || envelope.runRoot !== run.runRoot || envelope.imageStateRoot !== run.imageStateRoot) throw new Error('V5 run authority binding mismatch.');
  if (ownField(envelope, 'keyringRoot') !== expectedKeyringRoot) throw new Error('V5 run authority keyring root mismatch.');
}

function result(envelope: KnowledgeRunAuthorityEnvelopeV1): KnowledgeRunAuthorityVerificationV1 {
  const keyringRoot = ownField(envelope, 'keyringRoot');
  return { valid: true, envelopeRoot: runAuthorityRootV1(envelope), issuer: envelope.issuer, subject: envelope.subject, runId: envelope.runId, runRoot: envelope.runRoot, imageStateRoot: envelope.imageStateRoot, ...(keyringRoot === undefined ? {} : { keyringRoot }) };
}
function isDigest(value: unknown): value is Digest { if (typeof value !== 'string') return false; try { digestBytes(value); return true; } catch { return false; } }
