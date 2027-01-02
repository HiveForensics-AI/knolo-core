import { withPolicyReason } from './policy_problem.js';
import {
  canonicalCbor,
  digestDomain,
  mountKnowledgeImageV5,
  type CborValue,
  type Digest,
  type KnowledgeImageV5,
  type KnowledgePolicyRuleV1,
  type KnowledgePolicyV1,
} from './knowledge_image_v5.js';
import {
  evaluateKnowledgeQueryPolicyV5,
  type KnowledgeAuthorizationResultV1,
  type KnowledgePolicyActionV1,
} from './knowledge_policy_v5.js';
import {
  queryKnowledgeImageV5,
  type KnowledgeQueryPlanV1,
  type KnowledgeQueryResultV1,
} from './knowledge_query_v5.js';
import {
  authorityProblem,
  SIGNATURE_PROBLEM,
} from './utils/authority_problem.js';
import {
  verifyKnowledgeAuthorityEnvelopeWithEd25519,
  type Ed25519AuthorityKeyringV1,
} from './knowledge_crypto_v5.js';
import type {
  KnowledgeAuthorityEnvelopeV1,
  KnowledgeAuthorityVerificationV1,
  KnowledgeDelegationV1,
} from './knowledge_authority_v5.js';
import type { SubtleCrypto } from './utils/webcrypto_types.js';

export type KnowledgeAuthorityKeyringProviderV1 = (
  root: Digest | undefined
) =>
  | Ed25519AuthorityKeyringV1
  | undefined
  | Promise<Ed25519AuthorityKeyringV1 | undefined>;

export type KnowledgeAuthoritySessionInputV1 = {
  image: KnowledgeImageV5 | ArrayBufferLike | Uint8Array;
  expression: string | KnowledgeQueryPlanV1;
  policy: KnowledgePolicyV1;
  action?: KnowledgePolicyActionV1;
  envelope: KnowledgeAuthorityEnvelopeV1;
  now: number;
};

export type KnowledgeAuthoritySessionV1 = {
  version: 1;
  stateRoot: Digest;
  keyringRoot?: Digest;
  query: KnowledgeQueryResultV1;
  authorization: KnowledgeAuthorizationResultV1;
  authority: KnowledgeAuthorityVerificationV1;
  sessionRoot: Digest;
};

const STRICT_DIGEST_RE = /^sha256-[0-9a-f]{64}$/;

const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TAG_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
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
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER =
  typeof SharedArrayBuffer !== 'undefined'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;

type HostTypeCheck = (value: unknown) => boolean;

const MAX_ARRAY_LENGTH = 0xffff_ffff;
const DENSE_SCAN_THRESHOLD = 256;
const NOOP = (): void => {};
const WEAK_PROBE_KEY: object = {};
const PROMISE_THEN = Promise.prototype.then;
const HAS_OWN = Object.prototype.hasOwnProperty;
const REFLECT_APPLY = Reflect.apply;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_SET_ADD = WeakSet.prototype.add;
const CLEARED_PLAIN_OBJECTS = new WeakSet<object>();
const WELL_KNOWN_SYMBOLS = new Set<symbol>(
  Object.getOwnPropertyNames(Symbol)
    .map((key) => (Symbol as unknown as Record<string, unknown>)[key])
    .filter((val): val is symbol => typeof val === 'symbol')
);

const DOM_EXCEPTION_GETTER: ((this: unknown) => unknown) | undefined = (() => {
  if (typeof DOMException !== 'function' || !DOMException.prototype) {
    return undefined;
  }
  const plainEmpty = {};
  const plainWithFields = { name: 'x', message: 'y', code: 1 };
  let strippedNull: object;
  let strippedObjProto: object;
  try {
    strippedNull = Object.setPrototypeOf(new DOMException(''), null);
    strippedObjProto = Object.setPrototypeOf(
      new DOMException(''),
      Object.prototype
    );
  } catch {
    return undefined;
  }
  for (const prop of ['name', 'message', 'code'] as const) {
    const getter = Object.getOwnPropertyDescriptor(
      DOMException.prototype,
      prop
    )?.get;
    if (typeof getter !== 'function') continue;
    let throwsPlainEmpty = false;
    try {
      REFLECT_APPLY(getter, plainEmpty, []);
    } catch {
      throwsPlainEmpty = true;
    }
    if (!throwsPlainEmpty) continue;
    let throwsPlainFields = false;
    try {
      REFLECT_APPLY(getter, plainWithFields, []);
    } catch {
      throwsPlainFields = true;
    }
    if (!throwsPlainFields) continue;
    try {
      REFLECT_APPLY(getter, strippedNull, []);
      REFLECT_APPLY(getter, strippedObjProto, []);
      return getter;
    } catch {
      // try next getter
    }
  }
  return undefined;
})();

const DOM_EXCEPTION_BRAND_SYMBOLS: readonly symbol[] = (() => {
  if (typeof DOMException !== 'function') return [];
  try {
    const sample = new DOMException('');
    const plain = {};
    return Object.getOwnPropertySymbols(sample).filter(
      (sym) =>
        !WELL_KNOWN_SYMBOLS.has(sym) && !REFLECT_APPLY(HAS_OWN, plain, [sym])
    );
  } catch {
    return [];
  }
})();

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
] as const;

const SYMBOL_GUARDED_HOST_CHECK_NAMES = ['isKeyObject', 'isCryptoKey'] as const;

const HOST_BRAND_CHECKS: HostTypeCheck[] = UTIL_TYPES
  ? HOST_BRAND_CHECK_NAMES.map((name) => UTIL_TYPES[name]).filter(
      (fn): fn is HostTypeCheck => typeof fn === 'function'
    )
  : [];
const SYMBOL_GUARDED_HOST_CHECKS: HostTypeCheck[] = UTIL_TYPES
  ? SYMBOL_GUARDED_HOST_CHECK_NAMES.map((name) => UTIL_TYPES[name]).filter(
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

type BrandProbe = [Function | undefined, unknown[]];

const ALWAYS_PROBES: BrandProbe[] = [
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
  [DOM_EXCEPTION_GETTER, []],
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
  [Object.getPrototypeOf(new Map().entries()).next, []],
  [Object.getPrototypeOf(new Set().values()).next, []],
  [Object.getPrototypeOf([][Symbol.iterator]()).next, []],
  [Object.getPrototypeOf(''[Symbol.iterator]()).next, []],
  [
    typeof ''.matchAll === 'function'
      ? Object.getPrototypeOf(''.matchAll(/a/g)).next
      : undefined,
    [],
  ],
  [Object.getPrototypeOf((function* () {})()).return, []],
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
  if (DOM_EXCEPTION_BRAND_SYMBOLS.length > 0) {
    try {
      for (const sym of DOM_EXCEPTION_BRAND_SYMBOLS) {
        if (REFLECT_APPLY(HAS_OWN, value, [sym])) return true;
      }
    } catch {
      return true;
    }
  }
  if (Object.getOwnPropertySymbols(value).length > 0) {
    for (const check of SYMBOL_GUARDED_HOST_CHECKS) {
      if (check(value)) return true;
    }
    if (matchesProbeList(value, SYMBOL_GUARDED_PROBES)) {
      return true;
    }
  }
  if (canCache) {
    WEAK_SET_ADD.call(CLEARED_PLAIN_OBJECTS, value);
  }
  return false;
}

function hasOwn(record: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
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

// Note: avoids Object.prototype.toString.call(value) so descriptor-only Proxies
// observe zero `get` trap calls while still rejecting built-in slots and toStringTag.
function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || safeIsArray(value))
    return false;
  try {
    if (ArrayBuffer.isView(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (Symbol.toStringTag in value) return false;
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

type OwnReadResult =
  { present: false; value: undefined } | { present: true; value: unknown };

function readOwnProp(
  record: object,
  key: string,
  errorMessage: string
): OwnReadResult {
  let desc: PropertyDescriptor | undefined;
  try {
    desc = Object.getOwnPropertyDescriptor(record, key);
  } catch {
    throw new Error(errorMessage);
  }
  if (!desc) return { present: false, value: undefined };
  if (hasOwn(desc, 'value')) {
    return { present: true, value: desc.value };
  }
  if (typeof desc.get === 'function') {
    try {
      return { present: true, value: desc.get.call(record) };
    } catch {
      throw new Error(errorMessage);
    }
  }
  return { present: true, value: undefined };
}

function ownProp(
  record: Record<string, unknown>,
  key: string,
  errorMessage: string
): unknown {
  return readOwnProp(record, key, errorMessage).value;
}

function readOwnOrRejectInherited(
  record: object,
  key: string,
  errorMessage: string
): unknown {
  const read = readOwnProp(record, key, errorMessage);
  if (read.present) {
    return read.value;
  }
  let hasInherited = false;
  let inheritedValue: unknown;
  try {
    hasInherited = key in record;
    if (hasInherited) {
      inheritedValue = (record as Record<string, unknown>)[key];
    }
  } catch {
    throw new Error(errorMessage);
  }
  if (hasInherited && inheritedValue !== undefined) {
    throw new Error(errorMessage);
  }
  return undefined;
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    !Object.is(value, -0)
  );
}

function assertStrictDigest(value: unknown, label: string): Digest {
  if (typeof value !== 'string' || !STRICT_DIGEST_RE.test(value)) {
    throw new Error(`Malformed V5 authority session ${label}.`);
  }
  return value;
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
  try {
    if (value instanceof Uint8Array) return true;
    if (!ArrayBuffer.isView(value) || !TYPED_ARRAY_TAG_GETTER) return false;
    return TYPED_ARRAY_TAG_GETTER.call(value) === 'Uint8Array';
  } catch {
    return false;
  }
}

function isArrayBufferLike(value: unknown): value is ArrayBuffer {
  if (!value || typeof value !== 'object') return false;
  try {
    if (value instanceof ArrayBuffer) return true;
    if (!ARRAY_BUFFER_BYTE_LENGTH_GETTER) return false;
    ARRAY_BUFFER_BYTE_LENGTH_GETTER.call(value);
    return true;
  } catch {
    return false;
  }
}

function isSharedArrayBufferLike(value: unknown): value is SharedArrayBuffer {
  if (
    !value ||
    typeof value !== 'object' ||
    typeof SharedArrayBuffer === 'undefined'
  )
    return false;
  try {
    if (value instanceof SharedArrayBuffer) return true;
    if (!SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER) return false;
    SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER.call(value);
    return true;
  } catch {
    return false;
  }
}

function snapshotUint8Array(value: unknown, errorMessage: string): Uint8Array {
  if (!isUint8ArrayLike(value)) throw new Error(errorMessage);
  try {
    const backing = TYPED_ARRAY_BUFFER_GETTER
      ? TYPED_ARRAY_BUFFER_GETTER.call(value)
      : value.buffer;
    if (isDetachedArrayBuffer(backing)) throw new Error(errorMessage);
    const byteLength = TYPED_ARRAY_BYTE_LENGTH_GETTER
      ? Number(TYPED_ARRAY_BYTE_LENGTH_GETTER.call(value))
      : value.byteLength;
    if (byteLength === 0) throw new Error(errorMessage);
    const copy = new Uint8Array(byteLength);
    copy.set(value);
    return copy;
  } catch {
    throw new Error(errorMessage);
  }
}

function resolveVerifiedSessionImage(raw: unknown): KnowledgeImageV5 {
  if (isUint8ArrayLike(raw)) {
    const copy = snapshotUint8Array(
      raw,
      'Malformed V5 authority session image.'
    );
    return mountKnowledgeImageV5(copy);
  }
  if (isArrayBufferLike(raw)) {
    if (isDetachedArrayBuffer(raw))
      throw new Error('Malformed V5 authority session image.');
    const view = new Uint8Array(raw);
    if (view.byteLength === 0)
      throw new Error('Malformed V5 authority session image.');
    const copy = new Uint8Array(view.byteLength);
    copy.set(view);
    return mountKnowledgeImageV5(copy);
  }
  if (isSharedArrayBufferLike(raw)) {
    const view = new Uint8Array(raw);
    if (view.byteLength === 0)
      throw new Error('Malformed V5 authority session image.');
    const copy = new Uint8Array(view.byteLength);
    copy.set(view);
    return mountKnowledgeImageV5(copy);
  }
  if (!isPlainRecord(raw)) {
    throw new Error('Malformed V5 authority session image.');
  }
  const rawBytes = ownProp(
    raw,
    'bytes',
    'Malformed V5 authority session image.'
  );
  const stateRoot = ownProp(
    raw,
    'stateRoot',
    'Malformed V5 authority session image.'
  );
  const objects = ownProp(
    raw,
    'objects',
    'Malformed V5 authority session image.'
  );
  const commitRead = readOwnProp(
    raw,
    'commit',
    'Malformed V5 authority session image.'
  );
  const commit = commitRead.value;
  if (objects === undefined || !isUint8ArrayLike(rawBytes)) {
    throw new Error('Malformed V5 authority session image.');
  }
  const bytesCopy = snapshotUint8Array(
    rawBytes,
    'Malformed V5 authority session image.'
  );
  const mounted = mountKnowledgeImageV5(bytesCopy);
  if (stateRoot !== mounted.stateRoot) {
    throw new Error('V5 authority session image state root mismatch.');
  }
  if (commitRead.present && commit !== undefined) {
    if (!isPlainRecord(commit)) {
      throw new Error('V5 authority session image policy root mismatch.');
    }
    const policyRootRead = readOwnProp(
      commit,
      'policyRoot',
      'V5 authority session image policy root mismatch.'
    );
    if (
      !policyRootRead.present ||
      policyRootRead.value !== mounted.commit.policyRoot
    ) {
      throw new Error('V5 authority session image policy root mismatch.');
    }
  }
  return mounted;
}

function snapshotSessionPolicy(raw: unknown): KnowledgePolicyV1 {
  if (!isPlainRecord(raw)) {
    throw new Error('Malformed V5 authority session policy.');
  }
  const version = ownProp(
    raw,
    'version',
    'Malformed V5 authority session policy.'
  );
  const defaultEffect = ownProp(
    raw,
    'default',
    'Malformed V5 authority session policy.'
  );
  if (
    version !== 1 ||
    (defaultEffect !== 'allow' && defaultEffect !== 'deny')
  ) {
    throw new Error('Malformed V5 authority session policy.');
  }
  const rawRules = ownProp(
    raw,
    'rules',
    'Malformed V5 authority session policy.'
  );
  if (rawRules === undefined) {
    return { version: 1, default: defaultEffect };
  }
  if (!safeIsArray(rawRules)) {
    throw new Error('Malformed V5 authority session policy.');
  }
  const rules: KnowledgePolicyRuleV1[] = [];
  const length = readDenseArrayLength(
    rawRules,
    'Malformed V5 authority session policy.'
  );
  for (let i = 0; i < length; i += 1) {
    let rawRule: unknown;
    try {
      if (!Object.is(rawRules.length, length)) {
        throw new Error('Malformed V5 authority session policy.');
      }
      if (!hasOwn(rawRules, i)) {
        throw new Error('Malformed V5 authority session policy.');
      }
      rawRule = rawRules[i];
      if (!Object.is(rawRules.length, length)) {
        throw new Error('Malformed V5 authority session policy.');
      }
    } catch {
      throw new Error('Malformed V5 authority session policy.');
    }
    if (!isPlainRecord(rawRule)) {
      throw new Error('Malformed V5 authority session policy.');
    }
    const effect = ownProp(
      rawRule,
      'effect',
      'Malformed V5 authority session policy.'
    );
    const action = ownProp(
      rawRule,
      'action',
      'Malformed V5 authority session policy.'
    );
    const principal = ownProp(
      rawRule,
      'principal',
      'Malformed V5 authority session policy.'
    );
    const kind = ownProp(
      rawRule,
      'kind',
      'Malformed V5 authority session policy.'
    );
    if (
      (effect !== 'allow' && effect !== 'deny') ||
      (action !== 'query' && action !== 'read') ||
      (principal !== undefined &&
        (typeof principal !== 'string' || principal.length === 0)) ||
      (kind !== undefined && (typeof kind !== 'string' || kind.length === 0))
    ) {
      throw new Error('Malformed V5 authority session policy.');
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
      throw new Error('Malformed V5 authority session policy.');
    }
  } catch {
    throw new Error('Malformed V5 authority session policy.');
  }
  return { version: 1, default: defaultEffect, rules };
}

function snapshotSessionEnvelope(raw: unknown): {
  envelope: KnowledgeAuthorityEnvelopeV1;
  subject: string;
  requestedKeyringRoot: Digest | undefined;
} {
  if (!isPlainRecord(raw))
    throw new Error('Malformed V5 authority session envelope.');
  const rawKeyringRoot = readOwnOrRejectInherited(
    raw,
    'keyringRoot',
    'Malformed V5 authority session keyringRoot.'
  );
  const requestedKeyringRoot =
    rawKeyringRoot === undefined
      ? undefined
      : assertStrictDigest(rawKeyringRoot, 'keyringRoot');

  const version = ownProp(
    raw,
    'version',
    'Malformed V5 authority session envelope.'
  );
  const issuer = ownProp(
    raw,
    'issuer',
    'Malformed V5 authority session envelope.'
  );
  const subject = ownProp(
    raw,
    'subject',
    'Malformed V5 authority session envelope.'
  );
  const authorizationRoot = ownProp(
    raw,
    'authorizationRoot',
    'Malformed V5 authority session envelope.'
  );
  const issuedAt = ownProp(
    raw,
    'issuedAt',
    'Malformed V5 authority session envelope.'
  );
  const expiresAt = ownProp(
    raw,
    'expiresAt',
    'Malformed V5 authority session envelope.'
  );
  const algorithm = ownProp(
    raw,
    'algorithm',
    'Malformed V5 authority session envelope.'
  );
  const keyId = ownProp(
    raw,
    'keyId',
    'Malformed V5 authority session envelope.'
  );
  const rawDelegations = ownProp(
    raw,
    'delegations',
    'Malformed V5 authority session envelope.'
  );
  const rawSignature = ownProp(
    raw,
    'signature',
    'Malformed V5 authority session envelope.'
  );

  if (
    version !== 1 ||
    typeof issuer !== 'string' ||
    issuer.trim().length === 0 ||
    typeof subject !== 'string' ||
    subject.trim().length === 0 ||
    typeof authorizationRoot !== 'string' ||
    authorizationRoot.trim().length === 0 ||
    !isNonNegativeSafeInteger(issuedAt) ||
    !isNonNegativeSafeInteger(expiresAt) ||
    typeof algorithm !== 'string' ||
    algorithm.trim().length === 0 ||
    (keyId !== undefined &&
      (typeof keyId !== 'string' || keyId.trim().length === 0)) ||
    !safeIsArray(rawDelegations)
  ) {
    throw new Error(
      'Malformed V5 authority session envelope.' +
        authorityProblem({
          version,
          issuer,
          subject,
          authorizationRoot,
          issuedAt,
          expiresAt,
          algorithm,
          keyId,
          delegations: safeIsArray(rawDelegations) ? rawDelegations : null,
        })
    );
  }
  const signature = snapshotUint8Array(
    rawSignature,
    `Malformed V5 authority session envelope. ${SIGNATURE_PROBLEM}`
  );

  const delegations: KnowledgeDelegationV1[] = [];
  const delLength = readDenseArrayLength(
    rawDelegations,
    'Malformed V5 authority session envelope.'
  );
  for (let i = 0; i < delLength; i += 1) {
    let rawDel: unknown;
    try {
      if (!Object.is(rawDelegations.length, delLength)) {
        throw new Error('Malformed V5 authority session envelope.');
      }
      if (!hasOwn(rawDelegations, i)) {
        throw new Error('Malformed V5 authority session envelope.');
      }
      rawDel = rawDelegations[i];
      if (!Object.is(rawDelegations.length, delLength)) {
        throw new Error('Malformed V5 authority session envelope.');
      }
    } catch {
      throw new Error('Malformed V5 authority session envelope.');
    }
    if (!isPlainRecord(rawDel)) {
      throw new Error('Malformed V5 authority session envelope.');
    }
    const at = `delegations[${i}].`;
    const delVersion = ownProp(
      rawDel,
      'version',
      'Malformed V5 authority session envelope.'
    );
    const delegator = ownProp(
      rawDel,
      'delegator',
      'Malformed V5 authority session envelope.'
    );
    const delegatee = ownProp(
      rawDel,
      'delegatee',
      'Malformed V5 authority session envelope.'
    );
    const delAction = ownProp(
      rawDel,
      'action',
      'Malformed V5 authority session envelope.'
    );
    const delIssuedAt = ownProp(
      rawDel,
      'issuedAt',
      'Malformed V5 authority session envelope.'
    );
    const delExpiresAt = ownProp(
      rawDel,
      'expiresAt',
      'Malformed V5 authority session envelope.'
    );
    const delAlgorithm = ownProp(
      rawDel,
      'algorithm',
      'Malformed V5 authority session envelope.'
    );
    const delKeyId = ownProp(
      rawDel,
      'keyId',
      'Malformed V5 authority session envelope.'
    );
    const delRawSig = ownProp(
      rawDel,
      'signature',
      'Malformed V5 authority session envelope.'
    );
    if (
      delVersion !== 1 ||
      typeof delegator !== 'string' ||
      delegator.trim().length === 0 ||
      typeof delegatee !== 'string' ||
      delegatee.trim().length === 0 ||
      (delAction !== 'query' && delAction !== 'read') ||
      !isNonNegativeSafeInteger(delIssuedAt) ||
      !isNonNegativeSafeInteger(delExpiresAt) ||
      typeof delAlgorithm !== 'string' ||
      delAlgorithm.trim().length === 0 ||
      (delKeyId !== undefined &&
        (typeof delKeyId !== 'string' || delKeyId.trim().length === 0))
    ) {
      throw new Error(
        'Malformed V5 authority session envelope.' +
          authorityProblem(
            {
              version: delVersion,
              delegator,
              delegatee,
              action: delAction,
              issuedAt: delIssuedAt,
              expiresAt: delExpiresAt,
              algorithm: delAlgorithm,
              keyId: delKeyId,
            },
            at
          )
      );
    }
    const delSignature = snapshotUint8Array(
      delRawSig,
      `Malformed V5 authority session envelope. ${at}${SIGNATURE_PROBLEM}`
    );
    delegations.push({
      version: 1,
      delegator,
      delegatee,
      action: delAction,
      issuedAt: delIssuedAt,
      expiresAt: delExpiresAt,
      algorithm: delAlgorithm,
      ...(delKeyId === undefined ? {} : { keyId: delKeyId }),
      signature: delSignature,
    });
  }
  try {
    if (!Object.is(rawDelegations.length, delLength)) {
      throw new Error('Malformed V5 authority session envelope.');
    }
  } catch {
    throw new Error('Malformed V5 authority session envelope.');
  }

  const envelope: KnowledgeAuthorityEnvelopeV1 = {
    version: 1,
    issuer,
    subject,
    authorizationRoot: authorizationRoot as Digest,
    ...(requestedKeyringRoot === undefined
      ? {}
      : { keyringRoot: requestedKeyringRoot }),
    issuedAt,
    expiresAt,
    algorithm,
    ...(keyId === undefined ? {} : { keyId }),
    delegations,
    signature,
  };
  return { envelope, subject, requestedKeyringRoot };
}

function snapshotExpression(raw: unknown): string | KnowledgeQueryPlanV1 {
  if (typeof raw === 'string') {
    if (raw.trim().length === 0) {
      throw new Error('Malformed V5 authority session expression.');
    }
    return raw;
  }
  if (!isPlainRecord(raw)) {
    throw new Error('Malformed V5 authority session expression.');
  }
  return clonePlainRecord(raw, new Set()) as unknown as KnowledgeQueryPlanV1;
}

function clonePlainRecord(value: unknown, seen: Set<object>): unknown {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || Object.is(value, -0)) {
      throw new Error('Malformed V5 authority session expression.');
    }
    return value;
  }
  if (value === undefined) return undefined;
  if (typeof value !== 'object' || seen.has(value)) {
    throw new Error('Malformed V5 authority session expression.');
  }
  seen.add(value);
  try {
    if (safeIsArray(value)) {
      const length = readDenseArrayLength(
        value,
        'Malformed V5 authority session expression.'
      );
      const out: unknown[] = [];
      for (let i = 0; i < length; i += 1) {
        let item: unknown;
        try {
          if (!Object.is(value.length, length)) {
            throw new Error('Malformed V5 authority session expression.');
          }
          const desc = Object.getOwnPropertyDescriptor(value, String(i));
          if (!desc) {
            throw new Error('Malformed V5 authority session expression.');
          }
          if (hasOwn(desc, 'value')) {
            item = desc.value;
          } else if (typeof desc.get === 'function') {
            item = desc.get.call(value);
          } else {
            item = undefined;
          }
          if (!Object.is(value.length, length)) {
            throw new Error('Malformed V5 authority session expression.');
          }
        } catch {
          throw new Error('Malformed V5 authority session expression.');
        }
        out.push(clonePlainRecord(item, seen));
      }
      try {
        if (!Object.is(value.length, length)) {
          throw new Error('Malformed V5 authority session expression.');
        }
      } catch {
        throw new Error('Malformed V5 authority session expression.');
      }
      return out;
    }
    if (!isPlainRecord(value)) {
      throw new Error('Malformed V5 authority session expression.');
    }
    let out: Record<string, unknown>;
    let keys: Array<string | symbol>;
    try {
      out = Object.getPrototypeOf(value) === null ? Object.create(null) : {};
      keys = Reflect.ownKeys(value);
    } catch {
      throw new Error('Malformed V5 authority session expression.');
    }
    const descriptors: Array<[string, PropertyDescriptor]> = [];
    for (const key of keys) {
      if (typeof key !== 'string') continue;
      let desc: PropertyDescriptor | undefined;
      try {
        desc = Object.getOwnPropertyDescriptor(value, key);
      } catch {
        throw new Error('Malformed V5 authority session expression.');
      }
      if (!desc || !desc.enumerable) continue;
      descriptors.push([key, desc]);
    }
    for (const [key, desc] of descriptors) {
      let propValue: unknown;
      if (hasOwn(desc, 'value')) {
        propValue = desc.value;
      } else if (typeof desc.get === 'function') {
        try {
          propValue = desc.get.call(value);
        } catch {
          throw new Error('Malformed V5 authority session expression.');
        }
      } else {
        propValue = undefined;
      }
      Object.defineProperty(out, key, {
        value: clonePlainRecord(propValue, seen),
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
  const authorizationRoot = assertStrictDigest(
    ownProp(
      input,
      'authorizationRoot',
      'Malformed V5 authority session root input.'
    ),
    'authorizationRoot'
  );
  const envelopeRoot = assertStrictDigest(
    ownProp(
      input,
      'envelopeRoot',
      'Malformed V5 authority session root input.'
    ),
    'envelopeRoot'
  );
  const planRoot = assertStrictDigest(
    ownProp(input, 'planRoot', 'Malformed V5 authority session root input.'),
    'planRoot'
  );
  const resultRoot = assertStrictDigest(
    ownProp(input, 'resultRoot', 'Malformed V5 authority session root input.'),
    'resultRoot'
  );
  const stateRoot = assertStrictDigest(
    ownProp(input, 'stateRoot', 'Malformed V5 authority session root input.'),
    'stateRoot'
  );
  const rawKeyringRoot = readOwnOrRejectInherited(
    input,
    'keyringRoot',
    'Malformed V5 authority session keyringRoot.'
  );
  const keyringRoot =
    rawKeyringRoot === undefined
      ? null
      : assertStrictDigest(rawKeyringRoot, 'keyringRoot');
  return digestDomain(
    'authority-session',
    canonicalCbor({
      authorizationRoot,
      envelopeRoot,
      keyringRoot,
      planRoot,
      resultRoot,
      stateRoot,
      version: 1,
    } as unknown as CborValue)
  );
}

export async function verifyKnowledgeAuthoritySessionWithEd25519(
  input: KnowledgeAuthoritySessionInputV1,
  resolveKeyring: KnowledgeAuthorityKeyringProviderV1,
  cryptoLike?: { subtle: SubtleCrypto }
): Promise<KnowledgeAuthoritySessionV1> {
  if (typeof resolveKeyring !== 'function')
    throw new Error('V5 authority keyring provider is required.');
  if (!isPlainRecord(input))
    throw new Error('Malformed V5 authority session input.');
  const rawAction = readOwnOrRejectInherited(
    input,
    'action',
    'Malformed V5 authority session action.'
  );
  if (
    rawAction !== undefined &&
    rawAction !== 'query' &&
    rawAction !== 'read'
  ) {
    throw new Error('Malformed V5 authority session action.');
  }
  const action: KnowledgePolicyActionV1 = rawAction ?? 'query';

  const rawNow = ownProp(input, 'now', 'Malformed V5 authority session now.');
  if (!isNonNegativeSafeInteger(rawNow)) {
    throw new Error(
      'Malformed V5 authority session now.' + authorityProblem({ now: rawNow })
    );
  }
  const now = rawNow;

  const { envelope, subject, requestedKeyringRoot } = snapshotSessionEnvelope(
    ownProp(input, 'envelope', 'Malformed V5 authority session envelope.')
  );
  const expression = snapshotExpression(
    ownProp(input, 'expression', 'Malformed V5 authority session expression.')
  );
  const rawPolicy = ownProp(
    input,
    'policy',
    'Malformed V5 authority session policy.'
  );
  const policy = withPolicyReason(rawPolicy, () =>
    snapshotSessionPolicy(rawPolicy)
  );
  const rawImage = ownProp(
    input,
    'image',
    'Malformed V5 authority session image.'
  );
  if (rawImage === undefined)
    throw new Error('Malformed V5 authority session image.');
  const image = resolveVerifiedSessionImage(rawImage);

  const query = queryKnowledgeImageV5(image, expression);
  const authorization = evaluateKnowledgeQueryPolicyV5(
    image,
    query,
    policy,
    subject,
    action
  );
  const keyring = await resolveKeyring(requestedKeyringRoot);
  if (!keyring) throw new Error('V5 authority keyring root is unavailable.');
  const authority = await verifyKnowledgeAuthorityEnvelopeWithEd25519(
    image,
    query,
    policy,
    authorization,
    envelope,
    keyring,
    now,
    cryptoLike
  );
  if (authority.keyringRoot !== requestedKeyringRoot) {
    throw new Error('V5 authority session keyring root mismatch.');
  }
  const sessionRoot = authoritySessionRootV1({
    stateRoot: query.stateRoot,
    planRoot: query.planRoot,
    resultRoot: query.resultRoot,
    authorizationRoot: authorization.authorizationRoot,
    envelopeRoot: authority.envelopeRoot,
    keyringRoot: authority.keyringRoot,
  });
  return {
    version: 1,
    stateRoot: query.stateRoot,
    ...(authority.keyringRoot === undefined
      ? {}
      : { keyringRoot: authority.keyringRoot }),
    query,
    authorization,
    authority,
    sessionRoot,
  };
}
