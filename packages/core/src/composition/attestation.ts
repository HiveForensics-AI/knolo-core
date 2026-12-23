import { createKarSession, evaluateKar } from '../experimental/kar/session.js';
import { KarError } from '../experimental/kar/types.js';
import {
  authorityKeyringRootV1,
  type KnowledgeAuthorityKeyringV1,
} from '../knowledge_key_rotation_v5.js';
import {
  canonicalCbor,
  type CborValue,
  type Digest,
} from '../knowledge_image_v5.js';
import {
  ATTESTATION_DOMAIN,
  ATTESTATION_FORMAT,
  COMPOSITION_MAX_ALIAS_LENGTH,
  SIGNATURE_DOMAIN,
  SIGNATURE_FORMAT,
  STATEMENTS,
} from './constants.js';
import {
  decodeBase64,
  encodeBase64,
  exactKeys,
  requireDigest,
  rooted,
  validToken,
} from './codec.js';
import { CompositionError } from './errors.js';
import { assertCompositionRoot, type CompositionRecord } from './record.js';

export type AttestationStatement = (typeof STATEMENTS)[number];

export type AttestationSubject =
  | { kind: 'composition'; compositionRoot: Digest }
  | {
      kind: 'v5-image';
      stateRoot: Digest;
      objectRoot: Digest;
      commitDigest: Digest;
    }
  | {
      kind: 'kar-result';
      karRoot: Digest;
      knowledgeRoot: Digest;
      stateRoot: Digest;
    }
  | { kind: 'excerpt'; excerptRoot: Digest };

export type AttestationSignature = {
  format: typeof SIGNATURE_FORMAT;
  version: 1;
  attestationRoot: Digest;
  algorithm: 'Ed25519';
  principal: string;
  keyId: string;
  keyringRoot?: Digest;
  issuedAt: number;
  expiresAt: number;
  signature: string;
  signatureRoot: Digest;
};

export type CompositionAttestation = {
  format: typeof ATTESTATION_FORMAT;
  version: 1;
  attestationRoot: Digest;
  compositionRoot: Digest;
  subject: AttestationSubject;
  statement: AttestationStatement;
  signature?: AttestationSignature;
};

export type AttestationVerification =
  | {
      ok: true;
      attestationRoot: Digest;
      signature: 'absent' | 'verified' | 'content-only';
      usage: 'not-applicable' | 'not-rerun' | 'rerun';
    }
  | { ok: false; code: CompositionError['code']; path?: string };

export type SignatureInput = {
  principal: string;
  keyId: string;
  keyringRoot?: Digest;
  issuedAt: number;
  expiresAt: number;
  signature: Uint8Array;
};

export function createCompositionAttestation(input: {
  record: CompositionRecord;
  subject: AttestationSubject;
  statement: AttestationStatement;
}): { attestation: CompositionAttestation; attestationRoot: Digest } {
  if (!isPlainRecord(input)) {
    throw new CompositionError(
      'ATTESTATION_INVALID',
      'Attestation input must be an object.'
    );
  }
  const record = assertCompositionRoot(
    ownValue(input, 'record') as CompositionRecord
  );
  const statement = ownValue(input, 'statement');
  if (
    typeof statement !== 'string' ||
    !STATEMENTS.includes(statement as AttestationStatement)
  ) {
    throw new CompositionError(
      'ATTESTATION_INVALID',
      'statement must be mount, used, or cited.',
      'statement'
    );
  }
  const subject = normalizeSubject(
    ownValue(input, 'subject') as AttestationSubject,
    record,
    statement as AttestationStatement
  );
  const attestation = finish({
    compositionRoot: record.compositionRoot,
    subject,
    statement: statement as AttestationStatement,
  });
  return { attestation, attestationRoot: attestation.attestationRoot };
}

export function withCompositionSignature(
  attestation: CompositionAttestation,
  signature: SignatureInput
): CompositionAttestation {
  const parsed = parseAttestation(attestation);
  if (ownValue(parsed, 'signature') !== undefined)
    throw new CompositionError(
      'ATTESTATION_INVALID',
      'Attestation already has a signature.',
      'signature'
    );
  if (!isPlainRecord(signature))
    throw new CompositionError(
      'ATTESTATION_INVALID',
      'Signature input must be an object.',
      'signature'
    );
  const principal = requireAttestationToken(
    ownValue(signature, 'principal'),
    'signature.principal'
  );
  const keyId = requireAttestationToken(
    ownValue(signature, 'keyId'),
    'signature.keyId'
  );
  const issuedAt = requireTime(
    ownValue(signature, 'issuedAt'),
    'signature.issuedAt'
  );
  const expiresAt = requireTime(
    ownValue(signature, 'expiresAt'),
    'signature.expiresAt'
  );
  if (expiresAt <= issuedAt)
    throw new CompositionError(
      'ATTESTATION_INVALID',
      'expiresAt must be after issuedAt.',
      'signature.expiresAt'
    );
  const sigBytes = copyExactBytes(ownValue(signature, 'signature'), 64);
  if (!sigBytes) {
    throw new CompositionError(
      'ATTESTATION_INVALID',
      'Ed25519 signatures are 64 bytes.',
      'signature.signature'
    );
  }
  const envelope: Omit<AttestationSignature, 'signature' | 'signatureRoot'> = {
    format: SIGNATURE_FORMAT,
    version: 1,
    attestationRoot: parsed.attestationRoot,
    algorithm: 'Ed25519',
    principal,
    keyId,
    issuedAt,
    expiresAt,
  };
  const rawKeyringRoot = ownValue(signature, 'keyringRoot');
  if (rawKeyringRoot !== undefined)
    envelope.keyringRoot = requireDigest(
      rawKeyringRoot,
      'signature.keyringRoot',
      'ATTESTATION_INVALID'
    );
  const payload = signaturePayload(envelope);
  return {
    ...parsed,
    signature: {
      ...envelope,
      signature: encodeBase64(sigBytes),
      signatureRoot: rooted(SIGNATURE_DOMAIN, {
        payload,
        signature: sigBytes,
      } as unknown as CborValue),
    },
  };
}

export function attestationSignaturePayload(
  envelope: Omit<AttestationSignature, 'signature' | 'signatureRoot'>
): Uint8Array {
  return signaturePayload(envelope);
}

export async function verifyCompositionAttestation(
  attestation: unknown,
  options: {
    now?: number;
    checkSignature?: boolean;
    publicKey?: Uint8Array;
    keyring?: KnowledgeAuthorityKeyringV1;
    verifySignature?: (
      message: Uint8Array,
      signature: Uint8Array,
      publicKey: Uint8Array
    ) => Promise<boolean> | boolean;
    karMaterial?: {
      image: Uint8Array;
      graph: unknown;
      proposition: string;
      plan: unknown;
    };
    requireUsage?: boolean;
  } = {}
): Promise<AttestationVerification> {
  try {
    if (!isPlainRecord(options)) {
      throw new CompositionError(
        'ATTESTATION_INVALID',
        'Verification options must be an object.',
        'options'
      );
    }
    const checkSignature = ownValue(options, 'checkSignature');
    if (checkSignature !== undefined && typeof checkSignature !== 'boolean') {
      throw new CompositionError(
        'ATTESTATION_INVALID',
        'checkSignature must be a boolean.',
        'checkSignature'
      );
    }
    const requireUsage = ownValue(options, 'requireUsage');
    if (requireUsage !== undefined && typeof requireUsage !== 'boolean') {
      throw new CompositionError(
        'ATTESTATION_INVALID',
        'requireUsage must be a boolean.',
        'requireUsage'
      );
    }
    const rawVerify = ownValue(options, 'verifySignature');
    if (rawVerify !== undefined && typeof rawVerify !== 'function') {
      throw new CompositionError(
        'ATTESTATION_INVALID',
        'verifySignature must be a function.',
        'verifySignature'
      );
    }
    const parsed = parseAttestation(attestation);
    if (attestationRootOf(parsed) !== parsed.attestationRoot) {
      return {
        ok: false,
        code: 'ATTESTATION_MISMATCH',
        path: 'attestationRoot',
      };
    }
    const parsedSignature = ownValue(parsed, 'signature') as
      AttestationSignature | undefined;
    let signature: 'absent' | 'verified' | 'content-only' = 'absent';
    if (parsedSignature && checkSignature !== false) {
      await verifyEnvelope(
        parsedSignature,
        parsed.attestationRoot,
        options,
        rawVerify as VerifySignatureFn | undefined
      );
      signature = 'verified';
    } else if (parsedSignature) {
      signature = 'content-only';
    }
    const usage = confirmUsage(parsed, options, requireUsage === true);
    return {
      ok: true,
      attestationRoot: parsed.attestationRoot,
      signature,
      usage,
    };
  } catch (error) {
    if (error instanceof CompositionError)
      return {
        ok: false,
        code: error.code,
        ...(error.path ? { path: error.path } : {}),
      };
    return { ok: false, code: 'ATTESTATION_INVALID' };
  }
}

function confirmUsage(
  attestation: CompositionAttestation,
  options: Record<string, unknown>,
  requireUsage: boolean
): 'not-applicable' | 'not-rerun' | 'rerun' {
  if (
    attestation.statement !== 'used' ||
    attestation.subject.kind !== 'kar-result'
  )
    return 'not-applicable';
  const karMaterial = ownValue(options, 'karMaterial');
  if (karMaterial === undefined) {
    if (requireUsage)
      throw new CompositionError(
        'COMPOSITION_MEMBER_MISSING',
        'used attestation is missing KAR material.',
        'subject'
      );
    return 'not-rerun';
  }
  if (!isPlainRecord(karMaterial)) {
    throw new CompositionError(
      'ATTESTATION_INVALID',
      'KAR material must be an object.',
      'subject'
    );
  }
  try {
    const session = createKarSession({
      image: ownValue(karMaterial, 'image') as Uint8Array,
      graph: ownValue(karMaterial, 'graph'),
    });
    const evaluation = evaluateKar(session, {
      proposition: ownValue(karMaterial, 'proposition') as string,
      plan: ownValue(karMaterial, 'plan'),
    });
    const subject = attestation.subject;
    if (
      evaluation.certificate.roots.karRoot !== subject.karRoot ||
      evaluation.certificate.roots.knowledgeRoot !== subject.knowledgeRoot ||
      session.image.stateRoot !== subject.stateRoot
    ) {
      throw new CompositionError(
        'ATTESTATION_MISMATCH',
        'KAR rerun does not match the attestation subject.',
        'subject'
      );
    }
    return 'rerun';
  } catch (error) {
    if (error instanceof CompositionError) throw error;
    if (error instanceof KarError)
      throw new CompositionError(
        'COMPOSITION_KAR_UNBOUND',
        error.message,
        'subject',
        error
      );
    throw new CompositionError(
      'ATTESTATION_INVALID',
      error instanceof Error ? error.message : String(error),
      'subject',
      error
    );
  }
}

type KeyringSnapshot = {
  version?: unknown;
  sequence?: unknown;
  keys: unknown[];
  rotations?: unknown;
};

type VerifySignatureFn = (
  message: Uint8Array,
  signature: Uint8Array,
  publicKey: Uint8Array
) => Promise<boolean> | boolean;

async function verifyEnvelope(
  signature: AttestationSignature,
  attestationRoot: Digest,
  options: Record<string, unknown>,
  verifySignature?: VerifySignatureFn
): Promise<void> {
  const now = ownValue(options, 'now');
  if (!isNonNegativeSafeInteger(now)) {
    throw new CompositionError(
      'ATTESTATION_INVALID',
      'Signature verification requires a non-negative safe integer now.',
      'now'
    );
  }
  if (now < signature.issuedAt || now >= signature.expiresAt) {
    throw new CompositionError(
      'ATTESTATION_EXPIRED',
      'Attestation signature is outside its validity window.',
      'signature'
    );
  }
  if (signature.attestationRoot !== attestationRoot) {
    throw new CompositionError(
      'ATTESTATION_MISMATCH',
      'Signature attestationRoot does not match.',
      'signature.attestationRoot'
    );
  }
  const payload = signaturePayload(signature);
  const bytes = decodeEd25519Signature(
    signature.signature,
    'signature.signature'
  );
  const expectedRoot = rooted(SIGNATURE_DOMAIN, {
    payload,
    signature: bytes,
  } as unknown as CborValue);
  if (expectedRoot !== signature.signatureRoot) {
    throw new CompositionError(
      'ATTESTATION_MISMATCH',
      'signatureRoot does not match the envelope.',
      'signature.signatureRoot'
    );
  }
  const rawPublicKey = ownValue(options, 'publicKey');
  const rawKeyring = ownValue(options, 'keyring');
  const hasKeyring = rawKeyring !== undefined;
  let keyringSnapshot: KeyringSnapshot | null = null;
  if (hasKeyring) {
    try {
      keyringSnapshot = snapshotKeyring(rawKeyring);
    } catch {
      keyringSnapshot = null;
    }
  }
  const keyringRoot = ownValue(signature, 'keyringRoot') as Digest | undefined;
  if (keyringRoot !== undefined) {
    if (!keyringSnapshot) {
      throw new CompositionError(
        'ATTESTATION_KEY_MISMATCH',
        'keyringRoot does not match the supplied keyring.',
        'signature.keyringRoot'
      );
    }
    let computedRoot: Digest;
    try {
      computedRoot = authorityKeyringRootV1(
        keyringSnapshot as KnowledgeAuthorityKeyringV1
      );
    } catch {
      throw new CompositionError(
        'ATTESTATION_KEY_MISMATCH',
        'keyringRoot does not match the supplied keyring.',
        'signature.keyringRoot'
      );
    }
    if (computedRoot !== keyringRoot) {
      throw new CompositionError(
        'ATTESTATION_KEY_MISMATCH',
        'keyringRoot does not match the supplied keyring.',
        'signature.keyringRoot'
      );
    }
  }
  const publicKey = resolvePublicKey(
    signature,
    rawPublicKey,
    hasKeyring,
    keyringSnapshot,
    now
  );
  const verify = verifySignature ?? verifyEd25519;
  const ok = await verify(payload, bytes, publicKey);
  if (ok !== true)
    throw new CompositionError(
      'ATTESTATION_SIGNATURE_INVALID',
      'Ed25519 signature did not verify.',
      'signature.signature'
    );
}

function resolvePublicKey(
  signature: AttestationSignature,
  publicKey: unknown,
  hasKeyring: boolean,
  keyring: KeyringSnapshot | null,
  now: number
): Uint8Array {
  let checkedPublicKey: Uint8Array | undefined;
  if (publicKey !== undefined) {
    const copied = copyExactBytes(publicKey, 32);
    if (!copied) {
      throw new CompositionError(
        'ATTESTATION_KEY_MISMATCH',
        'Ed25519 public keys are 32 bytes.',
        'publicKey'
      );
    }
    checkedPublicKey = copied;
  }
  if (hasKeyring) {
    const keyringKey = resolveKeyringPublicKey(signature, keyring, now);
    if (
      checkedPublicKey !== undefined &&
      !bytesEqual(checkedPublicKey, keyringKey)
    ) {
      throw new CompositionError(
        'ATTESTATION_KEY_MISMATCH',
        'Supplied publicKey does not match the active keyring key.',
        'publicKey'
      );
    }
    return keyringKey;
  }
  if (checkedPublicKey !== undefined) return checkedPublicKey;
  throw new CompositionError(
    'ATTESTATION_KEY_MISMATCH',
    'Signature verification needs a public key or keyring.',
    'signature'
  );
}

function resolveKeyringPublicKey(
  signature: AttestationSignature,
  keyring: KeyringSnapshot | null,
  now: number
): Uint8Array {
  if (!keyring || !Array.isArray(keyring.keys)) {
    throw new CompositionError(
      'ATTESTATION_KEY_MISMATCH',
      'Keyring is malformed.',
      'signature'
    );
  }
  if (keyring.version !== undefined && keyring.version !== 1) {
    throw new CompositionError(
      'ATTESTATION_KEY_MISMATCH',
      'Unsupported keyring version.',
      'signature'
    );
  }
  const identity = keyring.keys.filter(
    (key): key is Record<string, unknown> =>
      isPlainRecord(key) &&
      ownValue(key, 'principal') === signature.principal &&
      ownValue(key, 'keyId') === signature.keyId
  );
  if (identity.length !== 1) {
    throw new CompositionError(
      'ATTESTATION_KEY_MISMATCH',
      'Keyring does not contain exactly one matching key.',
      'signature.keyId'
    );
  }
  const key = identity[0];
  const keyVersion = ownValue(key, 'version');
  if (keyVersion !== undefined && keyVersion !== 1) {
    throw new CompositionError(
      'ATTESTATION_KEY_MISMATCH',
      'Unsupported keyring key version.',
      'signature.keyId'
    );
  }
  const publicKey = ownValue(key, 'publicKey');
  if (
    ownValue(key, 'algorithm') !== 'Ed25519' ||
    !isUint8Array(publicKey) ||
    publicKey.length !== 32
  ) {
    throw new CompositionError(
      'ATTESTATION_KEY_MISMATCH',
      'Keyring key must be a 32-byte Ed25519 public key.',
      'signature.keyId'
    );
  }
  const notBefore = ownValue(key, 'notBefore');
  const notAfter = ownValue(key, 'notAfter');
  const revokedAt = ownValue(key, 'revokedAt');
  if (
    !isValidKeyTimestamp(notBefore) ||
    !isValidKeyTimestamp(notAfter) ||
    !isValidKeyTimestamp(revokedAt)
  ) {
    throw new CompositionError(
      'ATTESTATION_KEY_MISMATCH',
      'Keyring key has malformed validity timestamps.',
      'signature.keyId'
    );
  }
  if (
    notBefore !== undefined &&
    notAfter !== undefined &&
    notBefore >= notAfter
  ) {
    throw new CompositionError(
      'ATTESTATION_KEY_MISMATCH',
      'Keyring key validity window is inverted.',
      'signature.keyId'
    );
  }
  if (
    (notBefore !== undefined && now < notBefore) ||
    (notAfter !== undefined && now >= notAfter) ||
    (revokedAt !== undefined && now >= revokedAt)
  ) {
    throw new CompositionError(
      'ATTESTATION_KEY_MISMATCH',
      'Keyring key is outside its validity window.',
      'signature.keyId'
    );
  }
  return publicKey;
}

async function verifyEd25519(
  message: Uint8Array,
  signature: Uint8Array,
  publicKey: Uint8Array
): Promise<boolean> {
  if (publicKey.length !== 32 || signature.length !== 64) return false;
  const subtle = globalThis.crypto?.subtle;
  if (!subtle)
    throw new CompositionError(
      'ATTESTATION_INVALID',
      'WebCrypto SubtleCrypto is unavailable.',
      'signature'
    );
  try {
    const key = await subtle.importKey(
      'raw',
      publicKey.slice().buffer as ArrayBuffer,
      { name: 'Ed25519' },
      false,
      ['verify']
    );
    return await subtle.verify(
      { name: 'Ed25519' },
      key,
      signature.slice().buffer as ArrayBuffer,
      message.slice().buffer as ArrayBuffer
    );
  } catch {
    return false;
  }
}

function normalizeSubject(
  subject: AttestationSubject,
  record: CompositionRecord,
  statement: AttestationStatement
): AttestationSubject {
  if (!isPlainRecord(subject)) {
    throw new CompositionError(
      'ATTESTATION_INVALID',
      'Attestation subject is invalid.',
      'subject'
    );
  }
  const kind = ownValue(subject, 'kind');
  if (typeof kind !== 'string') {
    throw new CompositionError(
      'ATTESTATION_INVALID',
      'Attestation subject is invalid.',
      'subject'
    );
  }
  if (kind === 'composition') {
    exactKeys(
      subject,
      ['kind', 'compositionRoot'],
      'subject',
      'ATTESTATION_INVALID'
    );
    const compositionRoot = requireDigest(
      ownValue(subject, 'compositionRoot'),
      'subject.compositionRoot',
      'ATTESTATION_INVALID'
    );
    if (compositionRoot !== record.compositionRoot) {
      throw new CompositionError(
        'ATTESTATION_MISMATCH',
        'Composition subject does not match the record.',
        'subject.compositionRoot'
      );
    }
    return { kind: 'composition', compositionRoot };
  }
  if (kind === 'v5-image') {
    exactKeys(
      subject,
      ['kind', 'stateRoot', 'objectRoot', 'commitDigest'],
      'subject',
      'ATTESTATION_INVALID'
    );
    const image = {
      kind: 'v5-image' as const,
      stateRoot: requireDigest(
        ownValue(subject, 'stateRoot'),
        'subject.stateRoot',
        'ATTESTATION_INVALID'
      ),
      objectRoot: requireDigest(
        ownValue(subject, 'objectRoot'),
        'subject.objectRoot',
        'ATTESTATION_INVALID'
      ),
      commitDigest: requireDigest(
        ownValue(subject, 'commitDigest'),
        'subject.commitDigest',
        'ATTESTATION_INVALID'
      ),
    };
    if (
      !imageListed(
        record,
        image.stateRoot,
        image.objectRoot,
        image.commitDigest
      )
    ) {
      throw new CompositionError(
        'ATTESTATION_MISMATCH',
        'Image subject is not the host or a member.',
        'subject'
      );
    }
    return image;
  }
  if (kind === 'kar-result') {
    exactKeys(
      subject,
      ['kind', 'karRoot', 'knowledgeRoot', 'stateRoot'],
      'subject',
      'ATTESTATION_INVALID'
    );
    const result = {
      kind: 'kar-result' as const,
      karRoot: requireDigest(
        ownValue(subject, 'karRoot'),
        'subject.karRoot',
        'ATTESTATION_INVALID'
      ),
      knowledgeRoot: requireDigest(
        ownValue(subject, 'knowledgeRoot'),
        'subject.knowledgeRoot',
        'ATTESTATION_INVALID'
      ),
      stateRoot: requireDigest(
        ownValue(subject, 'stateRoot'),
        'subject.stateRoot',
        'ATTESTATION_INVALID'
      ),
    };
    if (statement === 'used' && !stateListed(record, result.stateRoot)) {
      throw new CompositionError(
        'ATTESTATION_MISMATCH',
        'used KAR subject stateRoot is not in the composition.',
        'subject.stateRoot'
      );
    }
    return result;
  }
  if (kind === 'excerpt') {
    exactKeys(
      subject,
      ['kind', 'excerptRoot'],
      'subject',
      'ATTESTATION_INVALID'
    );
    const excerptRoot = requireDigest(
      ownValue(subject, 'excerptRoot'),
      'subject.excerptRoot',
      'ATTESTATION_INVALID'
    );
    if (
      !record.members.some(
        (member) =>
          member.kind === 'excerpt' && member.excerptRoot === excerptRoot
      )
    ) {
      throw new CompositionError(
        'ATTESTATION_MISMATCH',
        'Excerpt subject is not a member.',
        'subject.excerptRoot'
      );
    }
    return { kind: 'excerpt', excerptRoot };
  }
  throw new CompositionError(
    'ATTESTATION_INVALID',
    'Unknown attestation subject.',
    'subject.kind'
  );
}

function imageListed(
  record: CompositionRecord,
  stateRoot: Digest,
  objectRoot: Digest,
  commitDigest: Digest
): boolean {
  if (
    record.host.kind === 'v5-image' &&
    record.host.stateRoot === stateRoot &&
    record.host.objectRoot === objectRoot &&
    record.host.commitDigest === commitDigest
  )
    return true;
  return record.members.some(
    (member) =>
      member.kind === 'v5-image' &&
      member.stateRoot === stateRoot &&
      member.objectRoot === objectRoot &&
      member.commitDigest === commitDigest
  );
}

function stateListed(record: CompositionRecord, stateRoot: Digest): boolean {
  if (record.host.kind === 'v5-image' && record.host.stateRoot === stateRoot)
    return true;
  return record.members.some(
    (member) => member.kind === 'v5-image' && member.stateRoot === stateRoot
  );
}

export function parseAttestation(value: unknown): CompositionAttestation {
  if (!isPlainRecord(value))
    throw new CompositionError(
      'ATTESTATION_INVALID',
      'Attestation must be an object.'
    );
  exactKeys(
    value,
    [
      'format',
      'version',
      'attestationRoot',
      'compositionRoot',
      'subject',
      'statement',
      'signature',
    ],
    'attestation',
    'ATTESTATION_INVALID'
  );
  if (
    ownValue(value, 'format') !== ATTESTATION_FORMAT ||
    ownValue(value, 'version') !== 1
  ) {
    throw new CompositionError(
      'COMPOSITION_UNSUPPORTED',
      'Unsupported attestation format.',
      'format'
    );
  }
  const statement = ownValue(value, 'statement');
  if (
    typeof statement !== 'string' ||
    !STATEMENTS.includes(statement as AttestationStatement)
  ) {
    throw new CompositionError(
      'ATTESTATION_INVALID',
      'statement must be mount, used, or cited.',
      'statement'
    );
  }
  const rawSubject = ownValue(value, 'subject');
  if (!isPlainRecord(rawSubject))
    throw new CompositionError(
      'ATTESTATION_INVALID',
      'Attestation subject is invalid.',
      'subject'
    );
  const attestation: CompositionAttestation = {
    format: ATTESTATION_FORMAT,
    version: 1,
    attestationRoot: requireDigest(
      ownValue(value, 'attestationRoot'),
      'attestationRoot',
      'ATTESTATION_INVALID'
    ),
    compositionRoot: requireDigest(
      ownValue(value, 'compositionRoot'),
      'compositionRoot',
      'ATTESTATION_INVALID'
    ),
    subject: subjectFromRecord(rawSubject),
    statement: statement as AttestationStatement,
  };
  if (
    attestation.subject.kind === 'composition' &&
    attestation.subject.compositionRoot !== attestation.compositionRoot
  ) {
    throw new CompositionError(
      'ATTESTATION_MISMATCH',
      'Composition subject does not match compositionRoot.',
      'subject.compositionRoot'
    );
  }
  const rawSignature = ownValue(value, 'signature');
  if (rawSignature !== undefined)
    attestation.signature = parseSignature(
      rawSignature,
      attestation.attestationRoot
    );
  if (attestationRootOf(attestation) !== attestation.attestationRoot) {
    throw new CompositionError(
      'ATTESTATION_MISMATCH',
      'attestationRoot does not match the body.',
      'attestationRoot'
    );
  }
  return attestation;
}

function subjectFromRecord(value: Record<string, unknown>): AttestationSubject {
  const kind = ownValue(value, 'kind');
  if (kind === 'composition') {
    exactKeys(
      value,
      ['kind', 'compositionRoot'],
      'subject',
      'ATTESTATION_INVALID'
    );
    return {
      kind: 'composition',
      compositionRoot: requireDigest(
        ownValue(value, 'compositionRoot'),
        'subject.compositionRoot',
        'ATTESTATION_INVALID'
      ),
    };
  }
  if (kind === 'v5-image') {
    exactKeys(
      value,
      ['kind', 'stateRoot', 'objectRoot', 'commitDigest'],
      'subject',
      'ATTESTATION_INVALID'
    );
    return {
      kind: 'v5-image',
      stateRoot: requireDigest(
        ownValue(value, 'stateRoot'),
        'subject.stateRoot',
        'ATTESTATION_INVALID'
      ),
      objectRoot: requireDigest(
        ownValue(value, 'objectRoot'),
        'subject.objectRoot',
        'ATTESTATION_INVALID'
      ),
      commitDigest: requireDigest(
        ownValue(value, 'commitDigest'),
        'subject.commitDigest',
        'ATTESTATION_INVALID'
      ),
    };
  }
  if (kind === 'kar-result') {
    exactKeys(
      value,
      ['kind', 'karRoot', 'knowledgeRoot', 'stateRoot'],
      'subject',
      'ATTESTATION_INVALID'
    );
    return {
      kind: 'kar-result',
      karRoot: requireDigest(
        ownValue(value, 'karRoot'),
        'subject.karRoot',
        'ATTESTATION_INVALID'
      ),
      knowledgeRoot: requireDigest(
        ownValue(value, 'knowledgeRoot'),
        'subject.knowledgeRoot',
        'ATTESTATION_INVALID'
      ),
      stateRoot: requireDigest(
        ownValue(value, 'stateRoot'),
        'subject.stateRoot',
        'ATTESTATION_INVALID'
      ),
    };
  }
  if (kind === 'excerpt') {
    exactKeys(value, ['kind', 'excerptRoot'], 'subject', 'ATTESTATION_INVALID');
    return {
      kind: 'excerpt',
      excerptRoot: requireDigest(
        ownValue(value, 'excerptRoot'),
        'subject.excerptRoot',
        'ATTESTATION_INVALID'
      ),
    };
  }
  throw new CompositionError(
    'ATTESTATION_INVALID',
    'Unknown attestation subject.',
    'subject.kind'
  );
}

function parseSignature(
  value: unknown,
  attestationRoot: Digest
): AttestationSignature {
  if (!isPlainRecord(value))
    throw new CompositionError(
      'ATTESTATION_INVALID',
      'Signature must be an object.',
      'signature'
    );
  exactKeys(
    value,
    [
      'format',
      'version',
      'attestationRoot',
      'algorithm',
      'principal',
      'keyId',
      'keyringRoot',
      'issuedAt',
      'expiresAt',
      'signature',
      'signatureRoot',
    ],
    'signature',
    'ATTESTATION_INVALID'
  );
  if (
    ownValue(value, 'format') !== SIGNATURE_FORMAT ||
    ownValue(value, 'version') !== 1 ||
    ownValue(value, 'algorithm') !== 'Ed25519'
  ) {
    throw new CompositionError(
      'ATTESTATION_INVALID',
      'Unsupported signature envelope.',
      'signature'
    );
  }
  const rawSignature = ownValue(value, 'signature');
  const signature: AttestationSignature = {
    format: SIGNATURE_FORMAT,
    version: 1,
    attestationRoot: requireDigest(
      ownValue(value, 'attestationRoot'),
      'signature.attestationRoot',
      'ATTESTATION_INVALID'
    ),
    algorithm: 'Ed25519',
    principal: requireAttestationToken(
      ownValue(value, 'principal'),
      'signature.principal'
    ),
    keyId: requireAttestationToken(ownValue(value, 'keyId'), 'signature.keyId'),
    issuedAt: requireTime(ownValue(value, 'issuedAt'), 'signature.issuedAt'),
    expiresAt: requireTime(ownValue(value, 'expiresAt'), 'signature.expiresAt'),
    signature: typeof rawSignature === 'string' ? rawSignature : '',
    signatureRoot: requireDigest(
      ownValue(value, 'signatureRoot'),
      'signature.signatureRoot',
      'ATTESTATION_INVALID'
    ),
  };
  decodeEd25519Signature(rawSignature, 'signature.signature');
  const rawKeyringRoot = ownValue(value, 'keyringRoot');
  if (rawKeyringRoot !== undefined)
    signature.keyringRoot = requireDigest(
      rawKeyringRoot,
      'signature.keyringRoot',
      'ATTESTATION_INVALID'
    );
  if (signature.expiresAt <= signature.issuedAt)
    throw new CompositionError(
      'ATTESTATION_INVALID',
      'expiresAt must be after issuedAt.',
      'signature.expiresAt'
    );
  if (signature.attestationRoot !== attestationRoot)
    throw new CompositionError(
      'ATTESTATION_MISMATCH',
      'Signature is bound to a different attestation.',
      'signature.attestationRoot'
    );
  return signature;
}

function finish(
  parts: Omit<
    CompositionAttestation,
    'format' | 'version' | 'attestationRoot' | 'signature'
  >
): CompositionAttestation {
  return {
    format: ATTESTATION_FORMAT,
    version: 1,
    attestationRoot: rooted(ATTESTATION_DOMAIN, attestationBody(parts)),
    ...parts,
  };
}

function attestationRootOf(attestation: CompositionAttestation): Digest {
  return rooted(ATTESTATION_DOMAIN, attestationBody(attestation));
}

function attestationBody(
  attestation: Pick<
    CompositionAttestation,
    'compositionRoot' | 'subject' | 'statement'
  >
): CborValue {
  return {
    version: 1,
    format: ATTESTATION_FORMAT,
    compositionRoot: attestation.compositionRoot,
    subject: attestation.subject,
    statement: attestation.statement,
  } as unknown as CborValue;
}

function signaturePayload(envelope: unknown): Uint8Array {
  if (!isPlainRecord(envelope)) {
    throw new CompositionError(
      'ATTESTATION_INVALID',
      'Signature envelope must be an object.',
      'signature'
    );
  }
  exactKeys(
    envelope,
    [
      'format',
      'version',
      'attestationRoot',
      'algorithm',
      'principal',
      'keyId',
      'keyringRoot',
      'issuedAt',
      'expiresAt',
      'signature',
      'signatureRoot',
    ],
    'signature',
    'ATTESTATION_INVALID'
  );
  if (
    ownValue(envelope, 'format') !== SIGNATURE_FORMAT ||
    ownValue(envelope, 'version') !== 1 ||
    ownValue(envelope, 'algorithm') !== 'Ed25519'
  ) {
    throw new CompositionError(
      'ATTESTATION_INVALID',
      'Unsupported signature envelope.',
      'signature'
    );
  }
  const issuedAt = requireTime(
    ownValue(envelope, 'issuedAt'),
    'signature.issuedAt'
  );
  const expiresAt = requireTime(
    ownValue(envelope, 'expiresAt'),
    'signature.expiresAt'
  );
  if (expiresAt <= issuedAt) {
    throw new CompositionError(
      'ATTESTATION_INVALID',
      'expiresAt must be after issuedAt.',
      'signature.expiresAt'
    );
  }
  const body: Record<string, string | number> = {
    version: 1,
    format: SIGNATURE_FORMAT,
    attestationRoot: requireDigest(
      ownValue(envelope, 'attestationRoot'),
      'signature.attestationRoot',
      'ATTESTATION_INVALID'
    ),
    algorithm: 'Ed25519',
    principal: requireAttestationToken(
      ownValue(envelope, 'principal'),
      'signature.principal'
    ),
    keyId: requireAttestationToken(
      ownValue(envelope, 'keyId'),
      'signature.keyId'
    ),
    issuedAt,
    expiresAt,
  };
  const rawKeyringRoot = ownValue(envelope, 'keyringRoot');
  if (rawKeyringRoot !== undefined) {
    body.keyringRoot = requireDigest(
      rawKeyringRoot,
      'signature.keyringRoot',
      'ATTESTATION_INVALID'
    );
  }
  return canonicalCbor(body as unknown as CborValue);
}

const KEY_FIELDS = [
  'version',
  'principal',
  'keyId',
  'algorithm',
  'publicKey',
  'notBefore',
  'notAfter',
  'revokedAt',
] as const;
const ROTATION_FIELDS = [
  'version',
  'kind',
  'issuer',
  'issuerKeyId',
  'principal',
  'previousKeyId',
  'keyId',
  'algorithm',
  'publicKey',
  'notBefore',
  'notAfter',
  'revokedAt',
  'issuedAt',
  'expiresAt',
  'signature',
] as const;

const TYPED_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  'byteLength'
)?.get;

function snapshotRecord(
  raw: unknown,
  fields: readonly string[],
  byteFields: readonly string[]
): Record<string, unknown> | null {
  if (!isPlainRecord(raw)) return null;
  const out: Record<string, unknown> = Object.create(null);
  for (const field of fields) {
    if (!hasOwn(raw, field)) continue;
    const value = raw[field];
    out[field] =
      byteFields.includes(field) && isUint8Array(value)
        ? copyBytes(value)
        : value;
  }
  return out;
}

function snapshotArray(
  raw: unknown[],
  fields: readonly string[],
  byteFields: readonly string[]
): unknown[] | null {
  const len = raw.length;
  if (Object.keys(raw).length !== len) return null;
  const out = new Array<unknown>(len);
  for (let i = 0; i < len; i += 1) {
    if (!hasOwn(raw, String(i))) return null;
    out[i] = snapshotRecord(raw[i], fields, byteFields);
  }
  return out;
}

function snapshotKeyring(raw: unknown): KeyringSnapshot | null {
  if (!isPlainRecord(raw)) return null;
  const rawKeys = ownValue(raw, 'keys');
  if (!Array.isArray(rawKeys)) return null;
  const keys = snapshotArray(rawKeys, KEY_FIELDS, ['publicKey']);
  if (!keys) return null;
  const snapshot: KeyringSnapshot = Object.create(null);
  if (hasOwn(raw, 'version')) snapshot.version = raw.version;
  if (hasOwn(raw, 'sequence')) snapshot.sequence = raw.sequence;
  snapshot.keys = keys;
  if (hasOwn(raw, 'rotations')) {
    const rawRotations = raw.rotations;
    snapshot.rotations = Array.isArray(rawRotations)
      ? snapshotArray(rawRotations, ROTATION_FIELDS, ['publicKey', 'signature'])
      : rawRotations;
  }
  return snapshot;
}

function decodeEd25519Signature(value: unknown, path: string): Uint8Array {
  if (typeof value !== 'string' || value.length !== 88) {
    throw new CompositionError(
      'ATTESTATION_INVALID',
      'Ed25519 signatures are 64 bytes.',
      path
    );
  }
  const bytes = decodeBase64(value, path);
  if (bytes.length !== 64) {
    throw new CompositionError(
      'ATTESTATION_INVALID',
      'Ed25519 signatures are 64 bytes.',
      path
    );
  }
  if (encodeBase64(bytes) !== value) {
    throw new CompositionError(
      'ATTESTATION_INVALID',
      `${path} must be canonical base64.`,
      path
    );
  }
  return bytes;
}

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(
        SharedArrayBuffer.prototype,
        'byteLength'
      )?.get
    : undefined;
const DATA_VIEW_BUFFER = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'buffer'
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

function hasBuiltinBrand(value: object): boolean {
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  try {
    if (value instanceof Error) return true;
  } catch {
    return true;
  }
  try {
    REFLECT_APPLY(DATE_GET_TIME, value, []);
    return true;
  } catch {
    /* not Date */
  }
  try {
    REFLECT_APPLY(MAP_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Map */
  }
  try {
    REFLECT_APPLY(SET_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Set */
  }
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    /* not Promise */
  }
  if (REGEXP_SOURCE) {
    try {
      REFLECT_APPLY(REGEXP_SOURCE, value, []);
      return true;
    } catch {
      /* not RegExp */
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (DATA_VIEW_BUFFER) {
    try {
      REFLECT_APPLY(DATA_VIEW_BUFFER, value, []);
      return true;
    } catch {
      /* not DataView */
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  for (const fn of [
    STRING_VALUE_OF,
    NUMBER_VALUE_OF,
    BOOLEAN_VALUE_OF,
    SYMBOL_VALUE_OF,
    ...(BIGINT_VALUE_OF ? [BIGINT_VALUE_OF] : []),
  ]) {
    try {
      REFLECT_APPLY(fn, value, []);
      return true;
    } catch {
      /* not boxed primitive */
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value) || ArrayBuffer.isView(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (proto !== null && REFLECT_APPLY(HAS_OWN, proto, [Symbol.toStringTag]))
      return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]')
      return false;
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

function hasOwn(record: object, key: string): boolean {
  try {
    return REFLECT_APPLY(HAS_OWN, record, [key]);
  } catch {
    return false;
  }
}

function ownValue(record: Record<string, unknown>, key: string): unknown {
  return hasOwn(record, key) ? record[key] : undefined;
}

function isUint8Array(value: unknown): value is Uint8Array {
  return value instanceof Uint8Array && ArrayBuffer.isView(value);
}

function copyBytes(value: Uint8Array): Uint8Array {
  const byteLength = TYPED_ARRAY_BYTE_LENGTH
    ? TYPED_ARRAY_BYTE_LENGTH.call(value)
    : value.byteLength;
  return byteLength === 0 ? new Uint8Array(0) : new Uint8Array(value);
}

function copyExactBytes(
  value: unknown,
  expectedLength: number
): Uint8Array | null {
  if (!isUint8Array(value)) return null;
  const byteLength = TYPED_ARRAY_BYTE_LENGTH
    ? TYPED_ARRAY_BYTE_LENGTH.call(value)
    : value.byteLength;
  if (byteLength !== expectedLength) return null;
  const copy = new Uint8Array(value);
  return copy.length === expectedLength ? copy : null;
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    !Object.is(value, -0)
  );
}

function requireAttestationToken(value: unknown, path: string): string {
  if (!validToken(value)) {
    throw new CompositionError(
      'ATTESTATION_INVALID',
      `${path} must be a token of 1–${COMPOSITION_MAX_ALIAS_LENGTH} characters.`,
      path
    );
  }
  return value;
}

function isValidKeyTimestamp(value: unknown): value is number | undefined {
  return value === undefined || isNonNegativeSafeInteger(value);
}

function bytesEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let index = 0; index < left.length; index += 1)
    diff |= left[index] ^ right[index];
  return diff === 0;
}

function requireTime(value: unknown, path: string): number {
  if (!isNonNegativeSafeInteger(value)) {
    throw new CompositionError(
      'ATTESTATION_INVALID',
      `${path} must be a safe integer.`,
      path
    );
  }
  return value;
}
