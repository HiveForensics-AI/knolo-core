import {
  canonicalCbor,
  digestDomain,
  mountKnowledgeImageV5,
  type CborValue,
  type Digest,
  type KnowledgeImageV5,
  type KnowledgePolicyV1,
} from './knowledge_image_v5.js';
import {
  evaluateKnowledgeQueryPolicyV5,
  type KnowledgeAuthorizationResultV1,
  type KnowledgePolicyActionV1,
} from './knowledge_policy_v5.js';
import {
  queryKnowledgeImageV5,
  type KnowledgeQueryPlanV5,
  type KnowledgeQueryResultV5,
} from './knowledge_query_v5.js';
import {
  verifyKnowledgeAuthorityEnvelopeWithEd25519,
  type Ed25519AuthorityKeyringV1,
} from './knowledge_crypto_v5.js';
import type { KnowledgeAuthorityEnvelopeV1, KnowledgeAuthorityVerificationV1 } from './knowledge_authority_v5.js';

export type KnowledgeAuthorityKeyringProviderV1 = (root: Digest | undefined) => Ed25519AuthorityKeyringV1 | undefined | Promise<Ed25519AuthorityKeyringV1 | undefined>;

export type KnowledgeAuthoritySessionInputV1 = {
  image: KnowledgeImageV5 | ArrayBufferLike | Uint8Array;
  expression: string | KnowledgeQueryPlanV5;
  policy: KnowledgePolicyV1;
  action?: KnowledgePolicyActionV1;
  envelope: KnowledgeAuthorityEnvelopeV1;
  now: number;
};

export type KnowledgeAuthoritySessionV1 = {
  version: 1;
  stateRoot: Digest;
  keyringRoot?: Digest;
  query: KnowledgeQueryResultV5;
  authorization: KnowledgeAuthorizationResultV1;
  authority: KnowledgeAuthorityVerificationV1;
  sessionRoot: Digest;
};

const STRICT_DIGEST_RE = /^sha256-[0-9a-f]{64}$/;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function ownProp(record: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key) ? record[key] : undefined;
}

function assertStrictDigest(value: unknown, label: string): Digest {
  if (typeof value !== 'string' || !STRICT_DIGEST_RE.test(value)) {
    throw new Error(`Malformed V5 authority session ${label}.`);
  }
  return value;
}

function snapshotBinaryImage(image: KnowledgeImageV5 | ArrayBufferLike | Uint8Array): KnowledgeImageV5 {
  if (
    image instanceof Uint8Array ||
    image instanceof ArrayBuffer ||
    (typeof SharedArrayBuffer !== 'undefined' && image instanceof SharedArrayBuffer)
  ) {
    return mountKnowledgeImageV5(image);
  }
  return image as KnowledgeImageV5;
}

export function authoritySessionRootV1(input: {
  stateRoot: Digest;
  planRoot: Digest;
  resultRoot: Digest;
  authorizationRoot: Digest;
  envelopeRoot: Digest;
  keyringRoot?: Digest;
}): Digest {
  if (!isPlainRecord(input)) {
    throw new Error('Malformed V5 authority session root input.');
  }
  const authorizationRoot = assertStrictDigest(ownProp(input, 'authorizationRoot'), 'authorizationRoot');
  const envelopeRoot = assertStrictDigest(ownProp(input, 'envelopeRoot'), 'envelopeRoot');
  const planRoot = assertStrictDigest(ownProp(input, 'planRoot'), 'planRoot');
  const resultRoot = assertStrictDigest(ownProp(input, 'resultRoot'), 'resultRoot');
  const stateRoot = assertStrictDigest(ownProp(input, 'stateRoot'), 'stateRoot');
  const hasOwnKeyringRoot = Object.prototype.hasOwnProperty.call(input, 'keyringRoot');
  const rawKeyringRoot = hasOwnKeyringRoot ? input.keyringRoot : undefined;
  if (!hasOwnKeyringRoot && 'keyringRoot' in input && input.keyringRoot !== undefined) {
    throw new Error('Malformed V5 authority session keyringRoot.');
  }
  const keyringRoot = rawKeyringRoot === undefined ? null : assertStrictDigest(rawKeyringRoot, 'keyringRoot');
  return digestDomain('authority-session', canonicalCbor({
    authorizationRoot,
    envelopeRoot,
    keyringRoot,
    planRoot,
    resultRoot,
    stateRoot,
    version: 1,
  } as unknown as CborValue));
}

export async function verifyKnowledgeAuthoritySessionWithEd25519(
  input: KnowledgeAuthoritySessionInputV1,
  resolveKeyring: KnowledgeAuthorityKeyringProviderV1,
  cryptoLike?: { subtle: SubtleCrypto },
): Promise<KnowledgeAuthoritySessionV1> {
  if (typeof resolveKeyring !== 'function') throw new Error('V5 authority keyring provider is required.');
  if (!isPlainRecord(input)) throw new Error('Malformed V5 authority session input.');
  const envelope = ownProp(input, 'envelope');
  if (!isPlainRecord(envelope)) throw new Error('Malformed V5 authority session envelope.');
  const hasOwnAction = Object.prototype.hasOwnProperty.call(input, 'action');
  if (!hasOwnAction && 'action' in input && input.action !== undefined) {
    throw new Error('Malformed V5 authority session action.');
  }
  const rawAction = hasOwnAction ? input.action : undefined;
  if (rawAction !== undefined && typeof rawAction !== 'string') {
    throw new Error('Malformed V5 authority session action.');
  }
  const action = (rawAction ?? 'query') as KnowledgePolicyActionV1;
  const hasOwnKeyringRoot = Object.prototype.hasOwnProperty.call(envelope, 'keyringRoot');
  if (!hasOwnKeyringRoot && 'keyringRoot' in envelope && envelope.keyringRoot !== undefined) {
    throw new Error('Malformed V5 authority session keyringRoot.');
  }
  const rawKeyringRoot = hasOwnKeyringRoot ? envelope.keyringRoot : undefined;
  const requestedKeyringRoot = rawKeyringRoot === undefined ? undefined : assertStrictDigest(rawKeyringRoot, 'keyringRoot');
  const rawImage = ownProp(input, 'image') as KnowledgeImageV5 | ArrayBufferLike | Uint8Array | undefined;
  if (rawImage === undefined) throw new Error('Malformed V5 authority session image.');
  const image = snapshotBinaryImage(rawImage);
  const expression = ownProp(input, 'expression') as string | KnowledgeQueryPlanV5;
  const policy = ownProp(input, 'policy') as KnowledgePolicyV1;
  const now = ownProp(input, 'now') as number;
  const subject = ownProp(envelope, 'subject') as string;
  const query = queryKnowledgeImageV5(image, expression);
  const authorization = evaluateKnowledgeQueryPolicyV5(image, query, policy, subject, action);
  const keyring = await resolveKeyring(requestedKeyringRoot);
  if (!keyring) throw new Error('V5 authority keyring root is unavailable.');
  const authority = await verifyKnowledgeAuthorityEnvelopeWithEd25519(image, query, policy, authorization, envelope as unknown as KnowledgeAuthorityEnvelopeV1, keyring, now, cryptoLike);
  const sessionRoot = authoritySessionRootV1({ stateRoot: query.stateRoot, planRoot: query.planRoot, resultRoot: query.resultRoot, authorizationRoot: authorization.authorizationRoot, envelopeRoot: authority.envelopeRoot, keyringRoot: authority.keyringRoot });
  return { version: 1, stateRoot: query.stateRoot, ...(authority.keyringRoot === undefined ? {} : { keyringRoot: authority.keyringRoot }), query, authorization, authority, sessionRoot };
}
