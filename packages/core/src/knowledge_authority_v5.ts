import {
  canonicalCbor,
  digestBytes,
  digestDomain,
  mountKnowledgeImageV5,
  type CborValue,
  type Digest,
  type KnowledgeImageV5,
} from './knowledge_image_v5.js';
import { withPolicyReason } from './policy_problem.js';
import {
  verifyKnowledgeAuthorizationResultV5,
  type KnowledgeAuthorizationResultV1,
  type KnowledgePolicyActionV1,
} from './knowledge_policy_v5.js';
import {
  authorityProblem,
  authorityWindowProblem,
  SIGNATURE_PROBLEM,
} from './utils/authority_problem.js';
import type {
  KnowledgePolicyRuleV1,
  KnowledgePolicyV1,
} from './knowledge_image_v5.js';
import type { KnowledgeQueryResultV1 } from './knowledge_query_v5.js';

type HostTypeCheck = (value: unknown) => boolean;

const MAX_DELEGATION_DEPTH = 8;
const MAX_ARRAY_LENGTH = 0xffff_ffff;
const DENSE_SCAN_THRESHOLD = 256;
const SHA256_DIGEST_RE = /^sha256-[0-9a-f]{64}$/;
const NOOP = (): void => {};
const WEAK_PROBE_KEY: object = {};
const PROMISE_THEN = Promise.prototype.then;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_SET_ADD = WeakSet.prototype.add;
const CLEARED_PLAIN_OBJECTS = new WeakSet<object>();

const UTIL_TYPES = ((): Record<string, HostTypeCheck> | undefined => {
  try {
    const host = globalThis as {
      process?: {
        getBuiltinModule?: (
          id: string
        ) => Record<string, HostTypeCheck> | undefined;
      };
    };
    return host.process?.getBuiltinModule?.('node:util/types');
  } catch {
    return undefined;
  }
})();

const HOST_BRAND_CHECK_NAMES = [
  'isNativeError',
  'isDate',
  'isRegExp',
  'isMap',
  'isSet',
  'isWeakMap',
  'isWeakSet',
  'isPromise',
  'isBoxedPrimitive',
  'isAnyArrayBuffer',
  'isArrayBufferView',
  'isArgumentsObject',
  'isGeneratorObject',
  'isMapIterator',
  'isSetIterator',
  'isModuleNamespaceObject',
  'isExternal',
  'isAsyncFunction',
  'isDataView',
  'isTypedArray',
  'isKeyObject',
  'isCryptoKey',
] as const;

const HOST_BRAND_CHECKS: HostTypeCheck[] = UTIL_TYPES
  ? HOST_BRAND_CHECK_NAMES.map((name) => UTIL_TYPES[name]).filter(
      (fn): fn is HostTypeCheck => typeof fn === 'function'
    )
  : [];
const HOST_IS_PROMISE =
  typeof UTIL_TYPES?.isPromise === 'function'
    ? UTIL_TYPES.isPromise
    : undefined;
const HOST_IS_PROXY =
  typeof UTIL_TYPES?.isProxy === 'function' ? UTIL_TYPES.isProxy : undefined;

function getterOf(
  proto: object | undefined,
  key: string
): Function | undefined {
  if (!proto) return undefined;
  return Object.getOwnPropertyDescriptor(proto, key)?.get;
}

const OBJ_HAS_OWN = Object.prototype.hasOwnProperty;
const WELL_KNOWN_SYMBOLS = new Set<symbol>(
  Object.getOwnPropertyNames(Symbol)
    .map((key) => (Symbol as unknown as Record<string, unknown>)[key])
    .filter((item): item is symbol => typeof item === 'symbol')
);
const DOM_EXCEPTION_PROTO: object | undefined =
  typeof DOMException === 'function' &&
  typeof DOMException.prototype === 'object' &&
  DOMException.prototype !== null
    ? DOMException.prototype
    : undefined;

const DOM_EXCEPTION_GETTER: Function | undefined = (() => {
  if (typeof DOMException !== 'function' || !DOM_EXCEPTION_PROTO) {
    return undefined;
  }
  let strippedNull: object;
  let strippedObj: object;
  try {
    strippedNull = Object.setPrototypeOf(new DOMException(''), null);
    strippedObj = Object.setPrototypeOf(new DOMException(''), Object.prototype);
  } catch {
    return undefined;
  }
  const plainEmpty = {};
  const plainFields = { name: 'x', message: 'y', code: 1 };
  for (const key of ['name', 'message', 'code']) {
    const getter = getterOf(DOM_EXCEPTION_PROTO, key);
    if (!getter) continue;
    let throwsOnEmpty = false;
    try {
      Reflect.apply(getter, plainEmpty, []);
    } catch {
      throwsOnEmpty = true;
    }
    if (!throwsOnEmpty) continue;
    let throwsOnFields = false;
    try {
      Reflect.apply(getter, plainFields, []);
    } catch {
      throwsOnFields = true;
    }
    if (!throwsOnFields) continue;
    try {
      Reflect.apply(getter, strippedNull, []);
      Reflect.apply(getter, strippedObj, []);
      return getter;
    } catch {
      // getter does not succeed on stripped DOMException
    }
  }
  return undefined;
})();

const DOM_EXCEPTION_BRAND_SYMBOLS: readonly symbol[] = (() => {
  if (typeof DOMException !== 'function') return [];
  try {
    return Object.getOwnPropertySymbols(new DOMException('')).filter(
      (sym) => Symbol.keyFor(sym) === undefined && !WELL_KNOWN_SYMBOLS.has(sym)
    );
  } catch {
    return [];
  }
})();

function hasDomExceptionBrandSymbol(value: object): boolean {
  if (DOM_EXCEPTION_BRAND_SYMBOLS.length === 0) return false;
  try {
    for (const sym of DOM_EXCEPTION_BRAND_SYMBOLS) {
      if (Reflect.apply(OBJ_HAS_OWN, value, [sym])) {
        return true;
      }
    }
    return false;
  } catch {
    return true;
  }
}

const MAP_ITER_NEXT: Function | undefined = (() => {
  try {
    const proto = Object.getPrototypeOf(new Map().entries());
    return typeof proto?.next === 'function' ? proto.next : undefined;
  } catch {
    return undefined;
  }
})();
const SET_ITER_NEXT: Function | undefined = (() => {
  try {
    const proto = Object.getPrototypeOf(new Set().values());
    return typeof proto?.next === 'function' ? proto.next : undefined;
  } catch {
    return undefined;
  }
})();
const ARRAY_ITER_NEXT: Function | undefined = (() => {
  try {
    const proto = Object.getPrototypeOf([].values());
    return typeof proto?.next === 'function' ? proto.next : undefined;
  } catch {
    return undefined;
  }
})();
const STRING_ITER_NEXT: Function | undefined = (() => {
  try {
    const proto = Object.getPrototypeOf(''[Symbol.iterator]());
    return typeof proto?.next === 'function' ? proto.next : undefined;
  } catch {
    return undefined;
  }
})();
const REGEXP_STRING_ITER_NEXT: Function | undefined = (() => {
  try {
    const proto = Object.getPrototypeOf('a'.matchAll(/a/g));
    return typeof proto?.next === 'function' ? proto.next : undefined;
  } catch {
    return undefined;
  }
})();
const SYNC_GEN_RETURN: Function | undefined = (() => {
  try {
    const proto = Object.getPrototypeOf((function* () {})());
    return typeof proto?.return === 'function' ? proto.return : undefined;
  } catch {
    return undefined;
  }
})();

type BrandProbe = [Function | undefined, unknown[]];

const ALWAYS_PROBES: BrandProbe[] = [
  [DOM_EXCEPTION_GETTER, []],
  [typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined, []],
  [
    typeof FinalizationRegistry === 'function'
      ? FinalizationRegistry.prototype.unregister
      : undefined,
    [WEAK_PROBE_KEY],
  ],
  [typeof URL === 'function' ? getterOf(URL.prototype, 'href') : undefined, []],
  [
    typeof URLSearchParams === 'function'
      ? URLSearchParams.prototype.has
      : undefined,
    [''],
  ],
  [
    typeof AbortController === 'function'
      ? getterOf(AbortController.prototype, 'signal')
      : undefined,
    [],
  ],
];

const SYMBOL_GUARDED_PROBES: BrandProbe[] = [
  [
    typeof Blob === 'function' ? getterOf(Blob.prototype, 'size') : undefined,
    [],
  ],
  [
    typeof AbortSignal === 'function'
      ? getterOf(AbortSignal.prototype, 'aborted')
      : undefined,
    [],
  ],
];

const FALLBACK_PROBES: BrandProbe[] = [
  [Date.prototype.getTime, []],
  [Map.prototype.has, [undefined]],
  [Set.prototype.has, [undefined]],
  [WeakMap.prototype.has, [WEAK_PROBE_KEY]],
  [WeakSet.prototype.has, [WEAK_PROBE_KEY]],
  [String.prototype.valueOf, []],
  [Number.prototype.valueOf, []],
  [Boolean.prototype.valueOf, []],
  [Symbol.prototype.valueOf, []],
  [typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined, []],
  [getterOf(RegExp.prototype, 'source'), []],
  [getterOf(ArrayBuffer.prototype, 'byteLength'), []],
  [
    typeof SharedArrayBuffer === 'function'
      ? getterOf(SharedArrayBuffer.prototype, 'byteLength')
      : undefined,
    [],
  ],
  [PROMISE_THEN, [NOOP, NOOP]],
  [MAP_ITER_NEXT, []],
  [SET_ITER_NEXT, []],
  [ARRAY_ITER_NEXT, []],
  [STRING_ITER_NEXT, []],
  [REGEXP_STRING_ITER_NEXT, []],
  [SYNC_GEN_RETURN, []],
];

function matchesProbeList(
  value: object,
  probes: readonly BrandProbe[]
): boolean {
  for (const [fn, args] of probes) {
    if (!fn) continue;
    try {
      Reflect.apply(fn, value, args);
      return true;
    } catch {
      // value does not carry this built-in slot
    }
  }
  return false;
}

function hasBuiltinBrand(value: object): boolean {
  const canCache = HOST_IS_PROXY !== undefined && !HOST_IS_PROXY(value);
  if (canCache && WEAK_SET_HAS.call(CLEARED_PLAIN_OBJECTS, value)) {
    return false;
  }
  if (DOM_EXCEPTION_PROTO !== undefined && value === DOM_EXCEPTION_PROTO) {
    return true;
  }
  if (HOST_BRAND_CHECKS.length > 0) {
    for (const check of HOST_BRAND_CHECKS) {
      if (check(value)) {
        if (HOST_IS_PROMISE && HOST_IS_PROMISE(value)) {
          try {
            Reflect.apply(PROMISE_THEN, value, [NOOP, NOOP]);
          } catch {
            // ignore hostile constructor getter
          }
        }
        return true;
      }
    }
  } else {
    if (value instanceof Error) return true;
    if (matchesProbeList(value, FALLBACK_PROBES)) return true;
  }
  if (matchesProbeList(value, ALWAYS_PROBES)) return true;
  if (hasDomExceptionBrandSymbol(value)) return true;
  if (
    Object.getOwnPropertySymbols(value).length > 0 &&
    matchesProbeList(value, SYMBOL_GUARDED_PROBES)
  ) {
    return true;
  }
  if (canCache) {
    WEAK_SET_ADD.call(CLEARED_PLAIN_OBJECTS, value);
  }
  return false;
}

const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TAG_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const ARRAY_BUFFER_DETACHED_GETTER = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;

export type KnowledgeDelegationV1 = {
  version: 1;
  delegator: string;
  delegatee: string;
  action: KnowledgePolicyActionV1;
  issuedAt: number;
  expiresAt: number;
  algorithm: string;
  keyId?: string;
  signature: Uint8Array;
};

export type KnowledgeAuthorityEnvelopeV1 = {
  version: 1;
  issuer: string;
  subject: string;
  authorizationRoot: Digest;
  keyringRoot?: Digest;
  issuedAt: number;
  expiresAt: number;
  algorithm: string;
  keyId?: string;
  delegations: KnowledgeDelegationV1[];
  signature: Uint8Array;
};

export type KnowledgeAuthorityVerificationV1 = {
  valid: true;
  envelopeRoot: Digest;
  issuer: string;
  subject: string;
  authorizationRoot: Digest;
  keyringRoot?: Digest;
  delegationDepth: number;
};

export type KnowledgeAuthorityVerificationOptionsV1 = {
  now: number;
  resolveKey: (
    principal: string,
    algorithm: string,
    keyId?: string
  ) => Uint8Array | undefined;
  verifySignature: (
    algorithm: string,
    key: Uint8Array,
    message: Uint8Array,
    signature: Uint8Array
  ) => boolean;
  maxDelegationDepth?: number;
  expectedKeyringRoot?: Digest;
};

export type KnowledgeAuthorityAsyncVerificationOptionsV1 = Omit<
  KnowledgeAuthorityVerificationOptionsV1,
  'verifySignature'
> & {
  verifySignature: (
    algorithm: string,
    key: Uint8Array,
    message: Uint8Array,
    signature: Uint8Array
  ) => boolean | Promise<boolean>;
};

type SnapshotOptionsBase = {
  now: number;
  expectedKeyringRoot?: Digest;
  maxDepth: number;
  resolveKey: KnowledgeAuthorityVerificationOptionsV1['resolveKey'];
};

type SnapshotSyncOptions = SnapshotOptionsBase & {
  verifySignature: KnowledgeAuthorityVerificationOptionsV1['verifySignature'];
};

type SnapshotAsyncOptions = SnapshotOptionsBase & {
  verifySignature: KnowledgeAuthorityAsyncVerificationOptionsV1['verifySignature'];
};

export function authorityEnvelopePayloadV1(
  envelope: KnowledgeAuthorityEnvelopeV1
): Uint8Array {
  const snapshot = snapshotEnvelopeForPayload(envelope, false);
  return encodeAuthorityEnvelopePayload(snapshot);
}

export function delegationPayloadV1(
  delegation: KnowledgeDelegationV1
): Uint8Array {
  const snapshot = snapshotDelegationForPayload(delegation, false);
  return encodeDelegationPayload(snapshot);
}

export function authorityEnvelopeRootV1(
  envelope: KnowledgeAuthorityEnvelopeV1
): Digest {
  const snapshot = snapshotEnvelopeForPayload(envelope, true);
  return digestDomain(
    'authority-envelope',
    canonicalCbor({
      payload: encodeAuthorityEnvelopePayload(snapshot),
      signature: snapshot.signature,
    } as unknown as CborValue)
  );
}

export function delegationRootV1(delegation: KnowledgeDelegationV1): Digest {
  const snapshot = snapshotDelegationForPayload(delegation, true);
  return digestDomain(
    'delegation',
    canonicalCbor({
      payload: encodeDelegationPayload(snapshot),
      signature: snapshot.signature,
    } as unknown as CborValue)
  );
}

export function verifyKnowledgeAuthorityEnvelopeV5(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  queryResult: KnowledgeQueryResultV1,
  policy: KnowledgePolicyV1,
  authorization: KnowledgeAuthorizationResultV1,
  envelope: KnowledgeAuthorityEnvelopeV1,
  options: KnowledgeAuthorityVerificationOptionsV1
): KnowledgeAuthorityVerificationV1 {
  const opts = validateVerificationOptions(options) as SnapshotSyncOptions;
  const image = resolveVerifiedImage(input);
  const snapshot = snapshotAuthorityEnvelope(envelope, opts.now, opts.maxDepth);
  const querySnapshot = snapshotQueryResult(queryResult);
  const policySnapshot = withPolicyReason(policy, () => snapshotPolicy(policy));
  const authSnapshot = snapshotAuthorizationResult(authorization);
  verifyKnowledgeAuthorizationResultV5(
    image,
    querySnapshot,
    policySnapshot,
    authSnapshot
  );
  if (
    authSnapshot.stateRoot !== image.stateRoot ||
    snapshot.envelope.authorizationRoot !== authSnapshot.authorizationRoot
  )
    throw new Error('V5 authority authorization root mismatch.');
  if (snapshot.envelope.keyringRoot !== opts.expectedKeyringRoot)
    throw new Error('V5 authority keyring root mismatch.');
  if (snapshot.envelope.subject !== authSnapshot.principal)
    throw new Error(
      'V5 authority subject does not match the authorization principal.'
    );

  for (let index = 0; index < snapshot.delegations.length; index += 1) {
    if (snapshot.delegations[index].delegation.action !== authSnapshot.action)
      throw new Error(
        `V5 delegation is invalid for this action or time. delegations[${index}].action must be "${authSnapshot.action}", as in the authorization.`
      );
  }
  verifyPrincipalSignature(
    snapshot.envelope.issuer,
    snapshot.envelope.algorithm,
    snapshot.envelope.keyId,
    snapshot.envelopePayload,
    snapshot.envelope.signature,
    opts
  );
  let previous = snapshot.envelope.issuer;
  for (let index = 0; index < snapshot.delegations.length; index += 1) {
    const { delegation, payload } = snapshot.delegations[index];
    if (delegation.delegator !== previous)
      throw new Error('V5 delegation chain is discontinuous.');
    verifyPrincipalSignature(
      delegation.delegator,
      delegation.algorithm,
      delegation.keyId,
      payload,
      delegation.signature,
      opts
    );
    previous = delegation.delegatee;
  }
  if (snapshot.delegations.length > 0 && previous !== snapshot.envelope.subject)
    throw new Error(
      'V5 delegation chain does not reach the authority subject.'
    );
  return {
    valid: true,
    envelopeRoot: snapshot.envelopeRoot,
    issuer: snapshot.envelope.issuer,
    subject: snapshot.envelope.subject,
    authorizationRoot: snapshot.envelope.authorizationRoot,
    ...(snapshot.envelope.keyringRoot === undefined
      ? {}
      : { keyringRoot: snapshot.envelope.keyringRoot }),
    delegationDepth: snapshot.delegations.length,
  };
}

export async function verifyKnowledgeAuthorityEnvelopeV5Async(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  queryResult: KnowledgeQueryResultV1,
  policy: KnowledgePolicyV1,
  authorization: KnowledgeAuthorizationResultV1,
  envelope: KnowledgeAuthorityEnvelopeV1,
  options: KnowledgeAuthorityAsyncVerificationOptionsV1
): Promise<KnowledgeAuthorityVerificationV1> {
  const opts = validateVerificationOptions(options) as SnapshotAsyncOptions;
  const image = resolveVerifiedImage(input);
  const snapshot = snapshotAuthorityEnvelope(envelope, opts.now, opts.maxDepth);
  const querySnapshot = snapshotQueryResult(queryResult);
  const policySnapshot = withPolicyReason(policy, () => snapshotPolicy(policy));
  const authSnapshot = snapshotAuthorizationResult(authorization);
  verifyKnowledgeAuthorizationResultV5(
    image,
    querySnapshot,
    policySnapshot,
    authSnapshot
  );
  if (
    authSnapshot.stateRoot !== image.stateRoot ||
    snapshot.envelope.authorizationRoot !== authSnapshot.authorizationRoot
  )
    throw new Error('V5 authority authorization root mismatch.');
  if (snapshot.envelope.keyringRoot !== opts.expectedKeyringRoot)
    throw new Error('V5 authority keyring root mismatch.');
  if (snapshot.envelope.subject !== authSnapshot.principal)
    throw new Error(
      'V5 authority subject does not match the authorization principal.'
    );

  for (let index = 0; index < snapshot.delegations.length; index += 1) {
    if (snapshot.delegations[index].delegation.action !== authSnapshot.action)
      throw new Error(
        `V5 delegation is invalid for this action or time. delegations[${index}].action must be "${authSnapshot.action}", as in the authorization.`
      );
  }
  await verifyPrincipalSignatureAsync(
    snapshot.envelope.issuer,
    snapshot.envelope.algorithm,
    snapshot.envelope.keyId,
    snapshot.envelopePayload,
    snapshot.envelope.signature,
    opts
  );
  let previous = snapshot.envelope.issuer;
  for (let index = 0; index < snapshot.delegations.length; index += 1) {
    const { delegation, payload } = snapshot.delegations[index];
    if (delegation.delegator !== previous)
      throw new Error('V5 delegation chain is discontinuous.');
    await verifyPrincipalSignatureAsync(
      delegation.delegator,
      delegation.algorithm,
      delegation.keyId,
      payload,
      delegation.signature,
      opts
    );
    previous = delegation.delegatee;
  }
  if (snapshot.delegations.length > 0 && previous !== snapshot.envelope.subject)
    throw new Error(
      'V5 delegation chain does not reach the authority subject.'
    );
  return {
    valid: true,
    envelopeRoot: snapshot.envelopeRoot,
    issuer: snapshot.envelope.issuer,
    subject: snapshot.envelope.subject,
    authorizationRoot: snapshot.envelope.authorizationRoot,
    ...(snapshot.envelope.keyringRoot === undefined
      ? {}
      : { keyringRoot: snapshot.envelope.keyringRoot }),
    delegationDepth: snapshot.delegations.length,
  };
}

function encodeAuthorityEnvelopePayload(
  envelope: KnowledgeAuthorityEnvelopeV1
): Uint8Array {
  return canonicalCbor({
    algorithm: envelope.algorithm,
    authorizationRoot: envelope.authorizationRoot,
    delegations: envelope.delegations.map((delegation) =>
      delegationRootPayload(delegation)
    ),
    expiresAt: envelope.expiresAt,
    issuedAt: envelope.issuedAt,
    issuer: envelope.issuer,
    subject: envelope.subject,
    version: envelope.version,
    ...(envelope.keyringRoot === undefined
      ? {}
      : { keyringRoot: envelope.keyringRoot }),
    ...(envelope.keyId === undefined ? {} : { keyId: envelope.keyId }),
  } as unknown as CborValue);
}

function encodeDelegationPayload(
  delegation: KnowledgeDelegationV1
): Uint8Array {
  return canonicalCbor({
    action: delegation.action,
    algorithm: delegation.algorithm,
    delegatee: delegation.delegatee,
    delegator: delegation.delegator,
    expiresAt: delegation.expiresAt,
    issuedAt: delegation.issuedAt,
    version: delegation.version,
    ...(delegation.keyId === undefined ? {} : { keyId: delegation.keyId }),
  } as unknown as CborValue);
}

function snapshotDelegationForPayload(
  raw: unknown,
  requireSignature: boolean,
  at = ''
): KnowledgeDelegationV1 {
  if (!isPlainRecord(raw)) throw new Error('Malformed V5 delegation.');
  const version = ownValue(raw, 'version', 'Malformed V5 delegation.');
  const delegator = ownValue(raw, 'delegator', 'Malformed V5 delegation.');
  const delegatee = ownValue(raw, 'delegatee', 'Malformed V5 delegation.');
  const action = ownValue(raw, 'action', 'Malformed V5 delegation.');
  const issuedAt = ownValue(raw, 'issuedAt', 'Malformed V5 delegation.');
  const expiresAt = ownValue(raw, 'expiresAt', 'Malformed V5 delegation.');
  const algorithm = ownValue(raw, 'algorithm', 'Malformed V5 delegation.');
  const keyId = ownValue(raw, 'keyId', 'Malformed V5 delegation.');
  const rawSig = ownValue(raw, 'signature', 'Malformed V5 delegation.');
  if (
    !requireSignature &&
    (version === undefined ||
      delegator === undefined ||
      delegatee === undefined ||
      action === undefined ||
      issuedAt === undefined ||
      expiresAt === undefined ||
      algorithm === undefined)
  ) {
    throw new Error('Unsupported V5 CBOR value.');
  }
  if (
    version !== 1 ||
    typeof delegator !== 'string' ||
    typeof delegatee !== 'string' ||
    (action !== 'query' && action !== 'read') ||
    typeof issuedAt !== 'number' ||
    !Number.isSafeInteger(issuedAt) ||
    Object.is(issuedAt, -0) ||
    typeof expiresAt !== 'number' ||
    !Number.isSafeInteger(expiresAt) ||
    Object.is(expiresAt, -0) ||
    typeof algorithm !== 'string' ||
    (keyId !== undefined && typeof keyId !== 'string')
  ) {
    throw new Error(
      'Malformed V5 delegation.' +
        authorityProblem(
          {
            version,
            delegator,
            delegatee,
            action,
            issuedAt,
            expiresAt,
            algorithm,
            keyId,
          },
          at
        )
    );
  }
  const signature = requireSignature
    ? snapshotUint8Array(
        rawSig,
        `Malformed V5 delegation. ${at}signature must be a Uint8Array.`,
        true
      )
    : rawSig === undefined
      ? new Uint8Array(0)
      : snapshotUint8Array(
          rawSig,
          `Malformed V5 delegation. ${at}signature must be a Uint8Array.`,
          true
        );
  return {
    version: 1,
    delegator,
    delegatee,
    action,
    issuedAt,
    expiresAt,
    algorithm,
    ...(keyId === undefined ? {} : { keyId }),
    signature,
  };
}

function snapshotEnvelopeForPayload(
  raw: unknown,
  requireSignature: boolean
): KnowledgeAuthorityEnvelopeV1 {
  if (!isPlainRecord(raw)) throw new Error('Malformed V5 authority envelope.');
  const version = ownValue(raw, 'version', 'Malformed V5 authority envelope.');
  const issuer = ownValue(raw, 'issuer', 'Malformed V5 authority envelope.');
  const subject = ownValue(raw, 'subject', 'Malformed V5 authority envelope.');
  const authorizationRoot = ownValue(
    raw,
    'authorizationRoot',
    'Malformed V5 authority envelope.'
  );
  const keyringRoot = ownValue(
    raw,
    'keyringRoot',
    'Malformed V5 authority envelope.'
  );
  const issuedAt = ownValue(
    raw,
    'issuedAt',
    'Malformed V5 authority envelope.'
  );
  const expiresAt = ownValue(
    raw,
    'expiresAt',
    'Malformed V5 authority envelope.'
  );
  const algorithm = ownValue(
    raw,
    'algorithm',
    'Malformed V5 authority envelope.'
  );
  const keyId = ownValue(raw, 'keyId', 'Malformed V5 authority envelope.');
  const rawDelegations = ownValue(
    raw,
    'delegations',
    'Malformed V5 authority envelope.'
  );
  const rawSig = ownValue(raw, 'signature', 'Malformed V5 authority envelope.');
  const isDelegationsArray = safeIsArray(rawDelegations);
  if (
    version !== 1 ||
    typeof issuer !== 'string' ||
    typeof subject !== 'string' ||
    typeof authorizationRoot !== 'string' ||
    (keyringRoot !== undefined && typeof keyringRoot !== 'string') ||
    typeof issuedAt !== 'number' ||
    !Number.isSafeInteger(issuedAt) ||
    Object.is(issuedAt, -0) ||
    typeof expiresAt !== 'number' ||
    !Number.isSafeInteger(expiresAt) ||
    Object.is(expiresAt, -0) ||
    typeof algorithm !== 'string' ||
    (keyId !== undefined && typeof keyId !== 'string') ||
    !isDelegationsArray
  ) {
    throw new Error(
      'Malformed V5 authority envelope.' +
        authorityProblem({
          version,
          issuer,
          subject,
          authorizationRoot,
          keyringRoot,
          issuedAt,
          expiresAt,
          algorithm,
          keyId,
          delegations: isDelegationsArray ? rawDelegations : null,
        })
    );
  }
  const delegations: KnowledgeDelegationV1[] = [];
  const length = readDenseArrayLength(
    rawDelegations,
    'Malformed V5 delegation.'
  );
  for (let index = 0; index < length; index += 1) {
    let rawItem: unknown;
    try {
      if (!Object.is(rawDelegations.length, length))
        throw new Error('Malformed V5 delegation.');
      if (!hasOwn(rawDelegations, String(index)))
        throw new Error('Malformed V5 delegation.');
      rawItem = rawDelegations[index];
      if (!Object.is(rawDelegations.length, length))
        throw new Error('Malformed V5 delegation.');
    } catch {
      throw new Error('Malformed V5 delegation.');
    }
    delegations.push(
      snapshotDelegationForPayload(rawItem, false, `delegations[${index}].`)
    );
  }
  try {
    if (!Object.is(rawDelegations.length, length))
      throw new Error('Malformed V5 delegation.');
  } catch {
    throw new Error('Malformed V5 delegation.');
  }
  const signature = requireSignature
    ? snapshotUint8Array(
        rawSig,
        'Malformed V5 authority envelope. signature must be a Uint8Array.',
        true
      )
    : rawSig === undefined
      ? new Uint8Array(0)
      : snapshotUint8Array(
          rawSig,
          'Malformed V5 authority envelope. signature must be a Uint8Array.',
          true
        );
  return {
    version: 1,
    issuer,
    subject,
    authorizationRoot: authorizationRoot as Digest,
    ...(keyringRoot === undefined
      ? {}
      : { keyringRoot: keyringRoot as Digest }),
    issuedAt,
    expiresAt,
    algorithm,
    ...(keyId === undefined ? {} : { keyId }),
    delegations,
    signature,
  };
}

function snapshotQueryResult(raw: unknown): KnowledgeQueryResultV1 {
  if (!isPlainRecord(raw)) throw new Error('Malformed V5 query result.');
  let hasToJson = false;
  try {
    hasToJson = 'toJSON' in raw;
  } catch {
    throw new Error('Malformed V5 query result.');
  }
  if (hasToJson) throw new Error('Malformed V5 query result.');
  const cloned = clonePlainJsonValue(
    raw,
    new Set(),
    'Malformed V5 query result.'
  ) as Record<string, unknown>;
  const version = cloned.version;
  const stateRoot = cloned.stateRoot;
  const plan = cloned.plan;
  const planRoot = cloned.planRoot;
  const hits = cloned.hits;
  const resultRoot = cloned.resultRoot;
  if (
    version !== 1 ||
    !isNonBlankString(stateRoot) ||
    !isPlainRecord(plan) ||
    !isNonBlankString(planRoot) ||
    !safeIsArray(hits) ||
    !isNonBlankString(resultRoot)
  ) {
    throw new Error('Malformed V5 query result.');
  }
  return cloned as unknown as KnowledgeQueryResultV1;
}

function snapshotPolicy(raw: unknown): KnowledgePolicyV1 {
  if (!isPlainRecord(raw)) throw new Error('Malformed V5 authority policy.');
  const version = ownValue(raw, 'version', 'Malformed V5 authority policy.');
  const defaultEffect = ownValue(
    raw,
    'default',
    'Malformed V5 authority policy.'
  );
  if (
    version !== 1 ||
    (defaultEffect !== 'allow' && defaultEffect !== 'deny')
  ) {
    throw new Error('Unsupported V5 policy.');
  }
  const rawRules = ownValue(raw, 'rules', 'Malformed V5 authority policy.');
  if (rawRules === undefined) {
    return { version: 1, default: defaultEffect };
  }
  if (!safeIsArray(rawRules)) {
    throw new Error('Malformed V5 authority policy.');
  }
  const rules: KnowledgePolicyRuleV1[] = [];
  const length = readDenseArrayLength(
    rawRules,
    'Malformed V5 authority policy.'
  );
  for (let index = 0; index < length; index += 1) {
    let rawRule: unknown;
    try {
      if (!Object.is(rawRules.length, length)) {
        throw new Error('Malformed V5 authority policy.');
      }
      if (!hasOwn(rawRules, String(index))) {
        throw new Error('Malformed V5 authority policy.');
      }
      rawRule = rawRules[index];
      if (!Object.is(rawRules.length, length)) {
        throw new Error('Malformed V5 authority policy.');
      }
    } catch {
      throw new Error('Malformed V5 authority policy.');
    }
    if (!isPlainRecord(rawRule)) {
      throw new Error('Malformed V5 authority policy.');
    }
    const effect = ownValue(
      rawRule,
      'effect',
      'Malformed V5 authority policy.'
    );
    const action = ownValue(
      rawRule,
      'action',
      'Malformed V5 authority policy.'
    );
    const principal = ownValue(
      rawRule,
      'principal',
      'Malformed V5 authority policy.'
    );
    const kind = ownValue(rawRule, 'kind', 'Malformed V5 authority policy.');
    if (
      (effect !== 'allow' && effect !== 'deny') ||
      (action !== 'query' && action !== 'read')
    ) {
      throw new Error('Invalid V5 policy rule.');
    }
    if (
      principal !== undefined &&
      (typeof principal !== 'string' || principal.length === 0)
    ) {
      throw new Error('Invalid V5 policy principal.');
    }
    if (kind !== undefined && (typeof kind !== 'string' || kind.length === 0)) {
      throw new Error('Invalid V5 policy kind.');
    }
    rules.push({
      effect,
      action,
      ...(principal === undefined ? {} : { principal }),
      ...(kind === undefined ? {} : { kind }),
    });
  }
  try {
    if (!Object.is(rawRules.length, length)) {
      throw new Error('Malformed V5 authority policy.');
    }
  } catch {
    throw new Error('Malformed V5 authority policy.');
  }
  return { version: 1, default: defaultEffect, rules };
}

function snapshotAuthorizationResult(
  raw: unknown
): KnowledgeAuthorizationResultV1 {
  if (!isPlainRecord(raw))
    throw new Error('Malformed V5 authorization result.');
  let hasToJson = false;
  try {
    hasToJson = 'toJSON' in raw;
  } catch {
    throw new Error('Malformed V5 authorization result.');
  }
  if (hasToJson) throw new Error('Malformed V5 authorization result.');
  const cloned = clonePlainJsonValue(raw, new Set()) as Record<string, unknown>;
  const stateRoot = cloned.stateRoot;
  const authorizationRoot = cloned.authorizationRoot;
  const principal = cloned.principal;
  const action = cloned.action;
  if (
    !isNonBlankString(stateRoot) ||
    !isNonBlankString(authorizationRoot) ||
    !isNonBlankString(principal) ||
    (action !== 'query' && action !== 'read')
  ) {
    throw new Error('Malformed V5 authorization result.');
  }
  return cloned as unknown as KnowledgeAuthorizationResultV1;
}

function clonePlainJsonValue(
  value: unknown,
  seen: Set<object>,
  errorMessage = 'Malformed V5 authorization result.'
): unknown {
  if (value === null || typeof value === 'string' || typeof value === 'boolean')
    return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || Object.is(value, -0))
      throw new Error(errorMessage);
    return value;
  }
  if (value === undefined) return undefined;
  if (typeof value !== 'object') throw new Error(errorMessage);
  if (seen.has(value)) throw new Error(errorMessage);
  let hasToJson = false;
  try {
    hasToJson = 'toJSON' in value;
  } catch {
    throw new Error(errorMessage);
  }
  if (hasToJson) throw new Error(errorMessage);
  seen.add(value);
  try {
    if (safeIsArray(value)) {
      const length = readDenseArrayLength(value, errorMessage);
      const out: unknown[] = [];
      for (let i = 0; i < length; i += 1) {
        let item: unknown;
        try {
          if (!Object.is(value.length, length)) throw new Error(errorMessage);
          if (!hasOwn(value, String(i))) throw new Error(errorMessage);
          item = value[i];
          if (!Object.is(value.length, length)) throw new Error(errorMessage);
        } catch {
          throw new Error(errorMessage);
        }
        out.push(clonePlainJsonValue(item, seen, errorMessage));
      }
      try {
        if (!Object.is(value.length, length)) throw new Error(errorMessage);
      } catch {
        throw new Error(errorMessage);
      }
      return out;
    }
    if (!isPlainRecord(value)) throw new Error(errorMessage);
    let out: Record<string, unknown>;
    let keys: string[];
    try {
      out = Object.getPrototypeOf(value) === null ? Object.create(null) : {};
      keys = Object.keys(value);
    } catch {
      throw new Error(errorMessage);
    }
    for (const key of keys) {
      let propValue: unknown;
      try {
        propValue = value[key];
      } catch {
        throw new Error(errorMessage);
      }
      Object.defineProperty(out, key, {
        value: clonePlainJsonValue(propValue, seen, errorMessage),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

function resolveVerifiedImage(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array
): KnowledgeImageV5 {
  const binary = trySnapshotBinaryInput(input);
  if (binary !== null) return mountKnowledgeImageV5(binary);
  if (!isKnowledgeImage(input))
    throw new Error('Malformed V5 knowledge image.');
  const rawBytes = ownValue(input, 'bytes', 'Malformed V5 knowledge image.');
  const bytes = snapshotUint8Array(
    rawBytes,
    'Malformed V5 knowledge image.',
    false
  );
  const stateRoot = ownValue(
    input,
    'stateRoot',
    'Malformed V5 knowledge image.'
  );
  let hasCommit = false;
  let commit: unknown;
  try {
    hasCommit = hasOwn(input, 'commit');
    commit = hasCommit
      ? (input as unknown as Record<string, unknown>).commit
      : undefined;
  } catch {
    throw new Error('Malformed V5 knowledge image.');
  }
  const mounted = mountKnowledgeImageV5(bytes);
  if (stateRoot !== mounted.stateRoot)
    throw new Error('V5 authority image state root mismatch.');
  if (hasCommit && commit !== undefined) {
    if (!isPlainRecord(commit)) {
      throw new Error('V5 authority image policy root mismatch.');
    }
    let hasPolicyRoot = false;
    let policyRoot: unknown;
    try {
      hasPolicyRoot = hasOwn(commit, 'policyRoot');
      policyRoot = hasPolicyRoot ? commit.policyRoot : undefined;
    } catch {
      throw new Error('V5 authority image policy root mismatch.');
    }
    if (!hasPolicyRoot || policyRoot !== mounted.commit.policyRoot) {
      throw new Error('V5 authority image policy root mismatch.');
    }
  }
  return mounted;
}

function validateVerificationOptions(
  options:
    | KnowledgeAuthorityVerificationOptionsV1
    | KnowledgeAuthorityAsyncVerificationOptionsV1
): SnapshotSyncOptions | SnapshotAsyncOptions {
  if (!isPlainRecord(options)) {
    throw new Error('Malformed V5 authority verification options.');
  }
  let hasRequired = false;
  try {
    hasRequired =
      hasOwn(options, 'now') &&
      hasOwn(options, 'resolveKey') &&
      hasOwn(options, 'verifySignature');
  } catch {
    throw new Error('Malformed V5 authority verification options.');
  }
  if (!hasRequired) {
    throw new Error('Malformed V5 authority verification options.');
  }
  const now = ownValue(
    options,
    'now',
    'Malformed V5 authority verification options.'
  );
  const resolveKey = ownValue(
    options,
    'resolveKey',
    'Malformed V5 authority verification options.'
  );
  const verifySignature = ownValue(
    options,
    'verifySignature',
    'Malformed V5 authority verification options.'
  );
  if (
    typeof resolveKey !== 'function' ||
    typeof verifySignature !== 'function'
  ) {
    throw new Error('Malformed V5 authority verification options.');
  }
  const expectedKeyringRoot = ownValue(
    options,
    'expectedKeyringRoot',
    'Malformed V5 authority verification options.'
  );
  if (
    expectedKeyringRoot !== undefined &&
    !isStrictDigest(expectedKeyringRoot)
  ) {
    throw new Error('Malformed V5 authority verification options.');
  }
  const rawMaxDepth = ownValue(
    options,
    'maxDelegationDepth',
    'Malformed V5 authority verification options.'
  );
  const maxDepth =
    rawMaxDepth === undefined ? MAX_DELEGATION_DEPTH : rawMaxDepth;
  if (!isNonNegativeSafeInteger(maxDepth) || maxDepth > MAX_DELEGATION_DEPTH) {
    throw new Error('V5 authority delegation depth exceeds the limit.');
  }
  return {
    now: now as number,
    expectedKeyringRoot,
    maxDepth,
    resolveKey:
      resolveKey as KnowledgeAuthorityVerificationOptionsV1['resolveKey'],
    verifySignature:
      verifySignature as KnowledgeAuthorityAsyncVerificationOptionsV1['verifySignature'],
  };
}

function snapshotAuthorityEnvelope(
  envelope: KnowledgeAuthorityEnvelopeV1,
  now: number,
  maxDepth: number
): {
  envelope: KnowledgeAuthorityEnvelopeV1;
  envelopePayload: Uint8Array;
  envelopeRoot: Digest;
  delegations: Array<{
    delegation: KnowledgeDelegationV1;
    payload: Uint8Array;
  }>;
} {
  if (!isPlainRecord(envelope))
    throw new Error('Malformed V5 authority envelope.');
  const version = ownValue(
    envelope,
    'version',
    'Malformed V5 authority envelope.'
  );
  const issuer = ownValue(
    envelope,
    'issuer',
    'Malformed V5 authority envelope.'
  );
  const subject = ownValue(
    envelope,
    'subject',
    'Malformed V5 authority envelope.'
  );
  const authorizationRoot = ownValue(
    envelope,
    'authorizationRoot',
    'Malformed V5 authority envelope.'
  );
  const algorithm = ownValue(
    envelope,
    'algorithm',
    'Malformed V5 authority envelope.'
  );
  const keyId = ownValue(envelope, 'keyId', 'Malformed V5 authority envelope.');
  const keyringRoot = ownValue(
    envelope,
    'keyringRoot',
    'Malformed V5 authority envelope.'
  );
  const rawDelegations = ownValue(
    envelope,
    'delegations',
    'Malformed V5 authority envelope.'
  );
  const rawSignature = ownValue(
    envelope,
    'signature',
    'Malformed V5 authority envelope.'
  );
  const isDelegationsArray = safeIsArray(rawDelegations);
  if (
    version !== 1 ||
    !isNonBlankString(issuer) ||
    !isNonBlankString(subject) ||
    !isNonBlankString(authorizationRoot) ||
    !isNonBlankString(algorithm) ||
    (keyId !== undefined && !isNonBlankString(keyId)) ||
    (keyringRoot !== undefined && !isStrictDigest(keyringRoot)) ||
    !isDelegationsArray
  ) {
    throw new Error(
      'Malformed V5 authority envelope.' +
        authorityProblem({
          version,
          issuer,
          subject,
          authorizationRoot,
          algorithm,
          keyId,
          keyringRoot,
          delegations: isDelegationsArray ? rawDelegations : null,
        })
    );
  }
  const signature = snapshotUint8Array(
    rawSignature,
    `Malformed V5 authority envelope. ${SIGNATURE_PROBLEM}`,
    false
  );
  if (keyringRoot !== undefined) digestBytes(keyringRoot);

  const issuedAt = ownValue(
    envelope,
    'issuedAt',
    'Malformed V5 authority envelope.'
  );
  const expiresAt = ownValue(
    envelope,
    'expiresAt',
    'Malformed V5 authority envelope.'
  );
  if (
    !isNonNegativeSafeInteger(now) ||
    !isNonNegativeSafeInteger(issuedAt) ||
    !isNonNegativeSafeInteger(expiresAt) ||
    issuedAt > now ||
    now >= expiresAt
  ) {
    throw new Error(
      'V5 authority envelope is outside its validity window.' +
        authorityWindowProblem(now, issuedAt, expiresAt)
    );
  }

  let delegationCount: number;
  try {
    delegationCount = rawDelegations.length;
  } catch {
    throw new Error('Malformed V5 delegation.');
  }
  if (!isValidArrayLength(delegationCount)) {
    throw new Error('Malformed V5 delegation.');
  }
  if (delegationCount > maxDepth)
    throw new Error('V5 authority delegation depth exceeds the limit.');
  if (delegationCount > 0) {
    try {
      if (
        !hasOwn(rawDelegations, '0') ||
        !hasOwn(rawDelegations, String(delegationCount - 1))
      ) {
        throw new Error('Malformed V5 delegation.');
      }
    } catch {
      throw new Error('Malformed V5 delegation.');
    }
  }

  const delegations: Array<{
    delegation: KnowledgeDelegationV1;
    payload: Uint8Array;
  }> = [];
  for (let index = 0; index < delegationCount; index += 1) {
    let raw: unknown;
    try {
      if (!Object.is(rawDelegations.length, delegationCount))
        throw new Error('Malformed V5 delegation.');
      if (!hasOwn(rawDelegations, String(index)))
        throw new Error('Malformed V5 delegation.');
      raw = rawDelegations[index];
      if (!Object.is(rawDelegations.length, delegationCount))
        throw new Error('Malformed V5 delegation.');
    } catch {
      throw new Error('Malformed V5 delegation.');
    }
    if (!isPlainRecord(raw)) throw new Error('Malformed V5 delegation.');
    const at = `delegations[${index}].`;
    const delVersion = ownValue(raw, 'version', 'Malformed V5 delegation.');
    const delegator = ownValue(raw, 'delegator', 'Malformed V5 delegation.');
    const delegatee = ownValue(raw, 'delegatee', 'Malformed V5 delegation.');
    const delAlgorithm = ownValue(raw, 'algorithm', 'Malformed V5 delegation.');
    const delKeyId = ownValue(raw, 'keyId', 'Malformed V5 delegation.');
    const delRawSignature = ownValue(
      raw,
      'signature',
      'Malformed V5 delegation.'
    );
    if (
      delVersion !== 1 ||
      !isNonBlankString(delegator) ||
      !isNonBlankString(delegatee) ||
      !isNonBlankString(delAlgorithm) ||
      (delKeyId !== undefined && !isNonBlankString(delKeyId))
    ) {
      throw new Error(
        'Malformed V5 delegation.' +
          authorityProblem(
            {
              version: delVersion,
              delegator,
              delegatee,
              algorithm: delAlgorithm,
              keyId: delKeyId,
            },
            at
          )
      );
    }
    const delSignature = snapshotUint8Array(
      delRawSignature,
      `Malformed V5 delegation. ${at}${SIGNATURE_PROBLEM}`,
      false
    );
    const delAction = ownValue(raw, 'action', 'Malformed V5 delegation.');
    const delIssuedAt = ownValue(raw, 'issuedAt', 'Malformed V5 delegation.');
    const delExpiresAt = ownValue(raw, 'expiresAt', 'Malformed V5 delegation.');
    if (
      (delAction !== 'query' && delAction !== 'read') ||
      !isNonNegativeSafeInteger(delIssuedAt) ||
      !isNonNegativeSafeInteger(delExpiresAt) ||
      delIssuedAt > now ||
      now >= delExpiresAt
    ) {
      throw new Error(
        'V5 delegation is invalid for this action or time.' +
          (authorityProblem({ action: delAction }, at) ||
            authorityWindowProblem(now, delIssuedAt, delExpiresAt, at))
      );
    }
    const copy: KnowledgeDelegationV1 = {
      version: 1,
      delegator,
      delegatee,
      action: delAction,
      issuedAt: delIssuedAt,
      expiresAt: delExpiresAt,
      algorithm: delAlgorithm,
      ...(delKeyId !== undefined ? { keyId: delKeyId } : {}),
      signature: delSignature,
    };
    delegations.push({
      delegation: copy,
      payload: encodeDelegationPayload(copy),
    });
  }
  try {
    if (!Object.is(rawDelegations.length, delegationCount))
      throw new Error('Malformed V5 delegation.');
  } catch {
    throw new Error('Malformed V5 delegation.');
  }

  const envelopeCopy: KnowledgeAuthorityEnvelopeV1 = {
    version: 1,
    issuer,
    subject,
    authorizationRoot: authorizationRoot as Digest,
    ...(keyringRoot !== undefined ? { keyringRoot } : {}),
    issuedAt,
    expiresAt,
    algorithm,
    ...(keyId !== undefined ? { keyId } : {}),
    delegations: delegations.map((entry) => entry.delegation),
    signature,
  };
  const envelopePayload = encodeAuthorityEnvelopePayload(envelopeCopy);
  const envelopeRoot = digestDomain(
    'authority-envelope',
    canonicalCbor({
      payload: envelopePayload,
      signature: envelopeCopy.signature,
    } as unknown as CborValue)
  );
  return {
    envelope: envelopeCopy,
    envelopePayload,
    envelopeRoot,
    delegations,
  };
}

function verifyPrincipalSignature(
  principal: string,
  algorithm: string,
  keyId: string | undefined,
  message: Uint8Array,
  signature: Uint8Array,
  options: SnapshotSyncOptions
): void {
  const rawKey = options.resolveKey(principal, algorithm, keyId);
  const key = trySnapshotNonEmptyUint8Array(rawKey);
  if (
    !key ||
    options.verifySignature(
      algorithm,
      key,
      message.slice(),
      signature.slice()
    ) !== true
  ) {
    throw new Error(
      `V5 authority signature verification failed for ${principal}.`
    );
  }
}

async function verifyPrincipalSignatureAsync(
  principal: string,
  algorithm: string,
  keyId: string | undefined,
  message: Uint8Array,
  signature: Uint8Array,
  options: SnapshotAsyncOptions
): Promise<void> {
  const rawKey = options.resolveKey(principal, algorithm, keyId);
  const key = trySnapshotNonEmptyUint8Array(rawKey);
  if (
    !key ||
    (await options.verifySignature(
      algorithm,
      key,
      message.slice(),
      signature.slice()
    )) !== true
  ) {
    throw new Error(
      `V5 authority signature verification failed for ${principal}.`
    );
  }
}

function delegationRootPayload(delegation: KnowledgeDelegationV1): Digest {
  return digestDomain(
    'delegation-payload',
    encodeDelegationPayload(delegation)
  );
}

function isDetachedArrayBuffer(buffer: unknown): boolean {
  if (!buffer || typeof buffer !== 'object') return false;
  if (ARRAY_BUFFER_DETACHED_GETTER) {
    try {
      return ARRAY_BUFFER_DETACHED_GETTER.call(buffer) === true;
    } catch {
      return false;
    }
  }
  try {
    new DataView(buffer as ArrayBufferLike);
    return false;
  } catch {
    return true;
  }
}

function isUint8ArrayLike(value: unknown): value is Uint8Array {
  if (!value || typeof value !== 'object') return false;
  if (!TYPED_ARRAY_TAG_GETTER) return false;
  try {
    if (!ArrayBuffer.isView(value)) return false;
    return TYPED_ARRAY_TAG_GETTER.call(value) === 'Uint8Array';
  } catch {
    return false;
  }
}

function isArrayBufferLike(value: unknown): value is ArrayBuffer {
  if (!value || typeof value !== 'object') return false;
  if (!ARRAY_BUFFER_BYTE_LENGTH_GETTER) return false;
  try {
    ARRAY_BUFFER_BYTE_LENGTH_GETTER.call(value);
    return true;
  } catch {
    return false;
  }
}

function snapshotUint8Array(
  value: unknown,
  errorMessage: string,
  allowEmpty: boolean
): Uint8Array {
  if (!isUint8ArrayLike(value)) throw new Error(errorMessage);
  try {
    const backing = TYPED_ARRAY_BUFFER_GETTER
      ? (TYPED_ARRAY_BUFFER_GETTER.call(value) as ArrayBufferLike)
      : value.buffer;
    if (isDetachedArrayBuffer(backing)) throw new Error(errorMessage);
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET_GETTER
      ? Number(TYPED_ARRAY_BYTE_OFFSET_GETTER.call(value))
      : value.byteOffset;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH_GETTER
      ? Number(TYPED_ARRAY_BYTE_LENGTH_GETTER.call(value))
      : value.byteLength;
    if (!allowEmpty && byteLength === 0) throw new Error(errorMessage);
    const slice = new Uint8Array(backing, byteOffset, byteLength);
    const copy = new Uint8Array(byteLength);
    copy.set(slice);
    return copy;
  } catch {
    throw new Error(errorMessage);
  }
}

function trySnapshotNonEmptyUint8Array(value: unknown): Uint8Array | null {
  if (!isUint8ArrayLike(value)) return null;
  try {
    const backing = TYPED_ARRAY_BUFFER_GETTER
      ? (TYPED_ARRAY_BUFFER_GETTER.call(value) as ArrayBufferLike)
      : value.buffer;
    if (isDetachedArrayBuffer(backing)) return null;
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET_GETTER
      ? Number(TYPED_ARRAY_BYTE_OFFSET_GETTER.call(value))
      : value.byteOffset;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH_GETTER
      ? Number(TYPED_ARRAY_BYTE_LENGTH_GETTER.call(value))
      : value.byteLength;
    if (byteLength === 0) return null;
    const slice = new Uint8Array(backing, byteOffset, byteLength);
    const copy = new Uint8Array(byteLength);
    copy.set(slice);
    return copy;
  } catch {
    return null;
  }
}

function trySnapshotBinaryInput(input: unknown): Uint8Array | null {
  if (isUint8ArrayLike(input)) {
    return snapshotUint8Array(input, 'Malformed V5 knowledge image.', false);
  }
  if (isArrayBufferLike(input)) {
    if (isDetachedArrayBuffer(input))
      throw new Error('Malformed V5 knowledge image.');
    try {
      const view = new Uint8Array(input);
      if (view.byteLength === 0)
        throw new Error('Malformed V5 knowledge image.');
      const copy = new Uint8Array(view.byteLength);
      copy.set(view);
      return copy;
    } catch {
      throw new Error('Malformed V5 knowledge image.');
    }
  }
  return null;
}

function safeIsArray(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function isValidArrayLength(len: unknown): len is number {
  return (
    typeof len === 'number' &&
    Number.isSafeInteger(len) &&
    len >= 0 &&
    len <= MAX_ARRAY_LENGTH &&
    !Object.is(len, -0)
  );
}

function readDenseArrayLength(arr: unknown[], errorMessage: string): number {
  let len: unknown;
  try {
    len = arr.length;
  } catch {
    throw new Error(errorMessage);
  }
  if (!isValidArrayLength(len)) {
    throw new Error(errorMessage);
  }
  if (len === 0) return 0;
  try {
    if (!hasOwn(arr, '0') || !hasOwn(arr, String(len - 1))) {
      throw new Error(errorMessage);
    }
    if (
      len > DENSE_SCAN_THRESHOLD &&
      Object.getOwnPropertyNames(arr).length < len + 1
    ) {
      throw new Error(errorMessage);
    }
  } catch {
    throw new Error(errorMessage);
  }
  return len;
}

function isKnowledgeImage(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array
): input is KnowledgeImageV5 {
  if (typeof input !== 'object' || input === null) return false;
  try {
    return (
      !safeIsArray(input) &&
      !isUint8ArrayLike(input) &&
      !isArrayBufferLike(input) &&
      hasOwn(input, 'stateRoot') &&
      hasOwn(input, 'objects')
    );
  } catch {
    return false;
  }
}

function ownValue(
  record: object,
  key: string,
  errorMessage = 'Malformed V5 authority envelope.'
): unknown {
  try {
    return hasOwn(record, key)
      ? (record as Record<string, unknown>)[key]
      : undefined;
  } catch {
    throw new Error(errorMessage);
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (
    !value ||
    typeof value !== 'object' ||
    safeIsArray(value) ||
    isUint8ArrayLike(value)
  )
    return false;
  try {
    if (ArrayBuffer.isView(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (Symbol.toStringTag in value) return false;
    if (Object.prototype.toString.call(value) !== '[object Object]')
      return false;
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

function hasOwn(record: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function isNonBlankString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isStrictDigest(value: unknown): value is Digest {
  return typeof value === 'string' && SHA256_DIGEST_RE.test(value);
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    !Object.is(value, -0)
  );
}
