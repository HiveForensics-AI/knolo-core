import {
  decodeCanonicalCbor,
  mountKnowledgeImageV5,
  verifyKnowledgeImageV5,
  type KnowledgeObjectV1,
} from './knowledge_image_v5.js';
import { sha256Hex } from './utils/sha256.js';
import { getTextDecoder, getTextEncoder } from './utils/utf8.js';

const EMAIL_ADDRESS = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/u;

const HOME_PATH =
  /(?:^|[\s"'`=(])(?:~\/|\/home\/|\/Users\/|[A-Za-z]:[\\/]Users[\\/])/u;

const PRIVATE_SCOPES = new Set(['memory', 'transcripts']);
const TEXT_CONTROLS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/gu;
const PATH_CONTROLS = /[\u0000-\u001f\u007f]/u;
const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const ARRAY_BUFFER_DETACHED = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;

export type KnowledgePublishSecretRuleV5 = {
  id: string;
  pattern: RegExp;
};

/**
 * Shared secret rules enforced at both build time (@knolo/box) and publish/export time.
 */
const INTERNAL_PUBLISH_SECRET_RULES_V5: ReadonlyArray<KnowledgePublishSecretRuleV5> =
  Object.freeze(
    [
      {
        id: 'private-key',
        pattern: /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/u,
      },
      // ghp_ personal, gho_ OAuth, ghu_ user-to-server, ghs_ server-to-server,
      // ghr_ refresh.
      { id: 'github-token', pattern: /\bgh[pousr]_[A-Za-z0-9]{20,}\b/u },
      {
        id: 'github-fine-grained-pat',
        pattern: /\bgithub_pat_[A-Za-z0-9_]+\b/u,
      },
      // AKIA long-lived keys and ASIA temporary STS keys.
      { id: 'aws-access-key', pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/u },
      { id: 'google-api-key', pattern: /\bAIza[0-9A-Za-z_-]{35}\b/u },
      { id: 'slack-token', pattern: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/u },
      {
        id: 'stripe-live-key',
        pattern: /\b(?:sk|rk)_live_[0-9A-Za-z]{16,}\b/u,
      },
      {
        id: 'bearer-token',
        pattern: /\bBearer[ \t]+[A-Za-z0-9\-._~+/]{20,}={0,2}\b/u,
      },
      { id: 'hub-token', pattern: /\bkno_[A-Za-z0-9]{16,}\b/u },
      { id: 'npm-token', pattern: /\bnpm_[A-Za-z0-9]{36}\b/u },
      { id: 'gitlab-token', pattern: /\bglpat-[0-9A-Za-z_-]{20,}/u },
      { id: 'ai-api-key', pattern: /\bsk-(?:ant|proj)-[0-9A-Za-z_-]{20,}/u },
      {
        id: 'slack-webhook',
        pattern:
          /\bhooks\.slack\.com\/services\/T[0-9A-Z]+\/B[0-9A-Z]+\/[0-9A-Za-z]{20,}/u,
      },
      {
        id: 'env-secret',
        // A variable whose name says it holds a secret, such as API_KEY,
        // OPENAI_API_KEY, GITHUB_TOKEN or DB_PASSWORD, set to a non-empty value.
        // The name must end in the secret word, so TOKEN_LIMIT=5 is not a hit.
        // A bare TOKEN suffix also names tokenizer special tokens and token
        // counts (PAD_TOKEN = "<pad>", EOS_TOKEN, MAX_TOKEN = 512), which are
        // common in ML code samples and are not credentials.
        pattern:
          /^[ \t]*(?:export[ \t]+)?(?:[A-Z][A-Z0-9]*_)*(?:SECRET|SECRET_KEY|API_KEY|API_TOKEN|ACCESS_TOKEN|AUTH_TOKEN|PRIVATE_TOKEN|ACCESS_KEY|PRIVATE_KEY|(?<!(?:^|[ \t_])(?:PAD|UNK|BOS|EOS|SOS|EOT|SEP|CLS|MASK|START|END|STOP|SPECIAL|MAX|MIN|NUM)_)TOKEN|PASSWORD|PASSWD)[ \t]*=[ \t]*\S+|^[ \t]*(?:export[ \t]+)?DATABASE_URL[ \t]*=[ \t]*\S+/mu,
      },
    ].map((rule) => Object.freeze(rule))
  );

export const KNOWLEDGE_PUBLISH_SECRET_RULES_V5: ReadonlyArray<KnowledgePublishSecretRuleV5> =
  INTERNAL_PUBLISH_SECRET_RULES_V5;

/**
 * Returns the rule ids of any publish secret rules that match the supplied text.
 * Matched secret text is never copied into the return value.
 */
export function matchKnowledgePublishSecretsV5(text: string): string[] {
  if (typeof text !== 'string') {
    throw new Error('Publish secret scan input must be a string.');
  }
  const normalized = normalizeControlSeparators(text);
  const matched: string[] = [];
  for (const rule of INTERNAL_PUBLISH_SECRET_RULES_V5) {
    if (rule.pattern.test(normalized)) {
      matched.push(rule.id);
    }
  }
  return matched;
}

export type KnowledgePublishFindingCodeV5 =
  'secret' | 'email' | 'home-path' | 'path' | 'private-scope' | 'license';

export type KnowledgePublishFindingV5 = {
  code: KnowledgePublishFindingCodeV5;
  scope?: string;
  path?: string;
  detail: string;
};

export type KnowledgePublishCheckOptionsV5 = {
  license?: string;
  allowPrivate?: boolean;
  allowFindings?: boolean;
};

export type KnowledgePublishReportV5 = {
  ok: boolean;
  verified: true;
  stateRoot: string;
  sha256: string;
  bytes: number;
  chunks: number;
  scopes: string[];
  license: string | null;
  overrides: string[];
  confirmations: string[];
  findings: KnowledgePublishFindingV5[];
};

export function checkKnowledgePublishV5(
  input: ArrayBufferLike | Uint8Array,
  options: KnowledgePublishCheckOptionsV5 = {}
): KnowledgePublishReportV5 {
  if (!isOptionsObject(options)) {
    throw new Error('Publish check options must be an object.');
  }
  const rawLicense = ownField(options, 'license');
  if (rawLicense !== undefined && typeof rawLicense !== 'string') {
    throw new Error('Publish check license option must be a string.');
  }
  const rawAllowPrivate = ownField(options, 'allowPrivate');
  if (rawAllowPrivate !== undefined && typeof rawAllowPrivate !== 'boolean') {
    throw new Error('Publish check allowPrivate option must be a boolean.');
  }
  const rawAllowFindings = ownField(options, 'allowFindings');
  if (rawAllowFindings !== undefined && typeof rawAllowFindings !== 'boolean') {
    throw new Error('Publish check allowFindings option must be a boolean.');
  }
  const allowPrivate = rawAllowPrivate === true;
  const allowFindings = rawAllowFindings === true;

  const bytes = snapshotInputBytes(input);
  const verified = verifyKnowledgeImageV5(bytes);
  const image = mountKnowledgeImageV5(bytes);
  const findings: KnowledgePublishFindingV5[] = [];
  const license = rawLicense?.trim() ?? '';
  if (!isSpdxExpression(license)) {
    findings.push({
      code: 'license',
      detail: 'license must be an SPDX expression',
    });
  }

  const boxImage = image.commit.actor === 'knolo-box';
  const scopes = new Set<string>();
  const privateScopes = new Set<string>();
  let chunks = 0;
  for (const object of image.objects) {
    const scope = stringField(object.meta, 'scope');
    const reportScope = safeReportValue(scope);
    if (reportScope) scopes.add(reportScope);
    if (scope && PRIVATE_SCOPES.has(scope)) privateScopes.add(scope);

    if (object.kind !== 'chunk') {
      const matches = new Set<string>();
      for (const value of [object.meta, nonChunkPayload(object)]) {
        for (const text of stringsIn(value, true)) {
          for (const ruleId of matchSecretsWithControlSeparators(text)) {
            matches.add(ruleId);
          }
        }
      }
      for (const ruleId of matches) {
        findings.push({
          code: 'secret',
          ...(reportScope ? { scope: reportScope } : {}),
          detail: `matched ${ruleId} in ${object.kind} object ${object.id}`,
        });
      }
      continue;
    }

    const chunk = object;
    chunks++;
    const chunkPath = stringField(chunk.meta, 'path');
    const chunkText = getTextDecoder().decode(chunk.bytes);
    const header = citationHeader(chunkText);
    const source = header
      ?.split('\n')
      .find((line) => line.startsWith('source: '))
      ?.slice('source: '.length);
    const located = safeReportValue(chunkPath ?? source);
    if (boxImage && !chunkPath) {
      findings.push(
        pathFinding(reportScope, undefined, 'chunk path is missing')
      );
    } else if (chunkPath !== undefined && relativePathProblem(chunkPath)) {
      findings.push(
        pathFinding(reportScope, located, 'chunk path is not relative')
      );
    }
    if (
      source !== undefined &&
      source !== chunkPath &&
      relativePathProblem(source)
    ) {
      findings.push(
        pathFinding(
          reportScope,
          safeReportValue(source),
          'chunk path is not relative'
        )
      );
    }
    const headers = [...stringsIn(chunk.meta, true)];
    if (header) headers.push(header);
    const normalizedHeaders = headers.map((value) =>
      normalizeControlSeparators(value)
    );
    if (normalizedHeaders.some((value) => EMAIL_ADDRESS.test(value))) {
      findings.push({
        code: 'email',
        ...(reportScope ? { scope: reportScope } : {}),
        ...(located ? { path: located } : {}),
        detail: 'email address in a chunk header',
      });
    }
    if (normalizedHeaders.some((value) => HOME_PATH.test(value))) {
      findings.push({
        code: 'home-path',
        ...(reportScope ? { scope: reportScope } : {}),
        ...(located ? { path: located } : {}),
        detail: 'absolute home path in a chunk header',
      });
    }
    const secretText = [chunkText, ...headers].join('\n');
    for (const ruleId of matchSecretsWithControlSeparators(secretText)) {
      findings.push({
        code: 'secret',
        ...(reportScope ? { scope: reportScope } : {}),
        ...(located ? { path: located } : {}),
        detail: `matched ${ruleId}`,
      });
    }
  }

  for (const scope of privateScopes) {
    findings.push({
      code: 'private-scope',
      scope,
      detail: `private scope ${scope}`,
    });
  }

  const overrides: string[] = [];
  if (allowPrivate) overrides.push('allow-private');
  if (allowFindings) overrides.push('allow-findings');
  const confirmations: string[] = [];
  if (allowPrivate && privateScopes.size > 0) {
    confirmations.push(
      `Private scopes included: ${[...privateScopes].sort().join(', ')}.`
    );
  }
  const blocking = findings.filter((finding) => {
    if (finding.code === 'license') return true;
    if (finding.code === 'private-scope') return !allowPrivate;
    return !allowFindings;
  });

  return {
    ok: blocking.length === 0,
    verified: true,
    stateRoot: verified.stateRoot,
    sha256: sha256Hex(bytes),
    bytes: bytes.byteLength,
    chunks,
    scopes: [...scopes].sort(),
    license: license || null,
    overrides,
    confirmations,
    findings,
  };
}

function isSpdxExpression(license: string): boolean {
  const identifier = /^[A-Za-z0-9][A-Za-z0-9.-]*$/u;
  let depth = 0;
  let expect: 'license' | 'exception' | 'operator' = 'license';
  let canAddException = false;
  for (const [token] of license.matchAll(/[()]|[^ ()]+/gu)) {
    if (token === '(') {
      if (expect !== 'license') return false;
      depth++;
    } else if (token === ')') {
      if (expect !== 'operator' || depth === 0) return false;
      depth--;
      canAddException = false;
    } else if (token === 'AND' || token === 'OR') {
      if (expect !== 'operator') return false;
      expect = 'license';
    } else if (token === 'WITH') {
      // WITH applies only to a single license, never a group or an exception.
      if (expect !== 'operator' || !canAddException) return false;
      expect = 'exception';
    } else {
      if (expect === 'operator' || token.length > 64) return false;
      const orLater = token.endsWith('+');
      if (
        orLater &&
        (expect !== 'license' || token.startsWith('LicenseRef-'))
      ) {
        return false;
      }
      if (!identifier.test(orLater ? token.slice(0, -1) : token)) return false;
      canAddException = expect === 'license';
      expect = 'operator';
    }
  }
  return depth === 0 && expect === 'operator';
}

function pathFinding(
  scope: string | undefined,
  chunkPath: string | undefined,
  detail: string
): KnowledgePublishFindingV5 {
  return {
    code: 'path',
    ...(scope ? { scope } : {}),
    ...(chunkPath ? { path: chunkPath } : {}),
    detail,
  };
}

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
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
const BOXED_VALUE_OF_FNS = [
  String.prototype.valueOf,
  Number.prototype.valueOf,
  Boolean.prototype.valueOf,
  Symbol.prototype.valueOf,
  ...(typeof BigInt === 'function' ? [BigInt.prototype.valueOf] : []),
];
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
  if (value instanceof Error) return true;
  try {
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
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
  for (const fn of BOXED_VALUE_OF_FNS) {
    try {
      REFLECT_APPLY(fn, value, []);
      return true;
    } catch {
      /* not boxed primitive */
    }
  }
  return false;
}

function isOptionsObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (
      Array.isArray(value) ||
      ArrayBuffer.isView(value) ||
      isArrayBuffer(value) ||
      isSharedArrayBuffer(value)
    ) {
      return false;
    }
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (
      proto !== Object.prototype &&
      proto !== null &&
      REFLECT_APPLY(HAS_OWN, proto, [Symbol.toStringTag])
    ) {
      return false;
    }
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

function ownField<T extends object, K extends keyof T>(
  value: T,
  key: K
): T[K] | undefined {
  return Object.prototype.hasOwnProperty.call(value, key)
    ? value[key]
    : undefined;
}

function stringField(
  meta: Record<string, unknown>,
  key: string
): string | undefined {
  const value = ownField(meta, key);
  return typeof value === 'string' ? value : undefined;
}

function normalizeControlSeparators(text: string): string {
  // Preserve line-anchored rules on either side of control separators.
  return text.replace(TEXT_CONTROLS, '\n');
}

function matchSecretsWithControlSeparators(text: string): string[] {
  return matchKnowledgePublishSecretsV5(text);
}

function isArrayBuffer(value: unknown): value is ArrayBuffer {
  if (!value || typeof value !== 'object' || !ARRAY_BUFFER_BYTE_LENGTH) {
    return false;
  }
  try {
    ARRAY_BUFFER_BYTE_LENGTH.call(value);
    return true;
  } catch {
    return false;
  }
}

function isSharedArrayBuffer(value: unknown): value is SharedArrayBuffer {
  if (!value || typeof value !== 'object' || !SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    return false;
  }
  try {
    SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value);
    return true;
  } catch {
    return false;
  }
}

function isDetachedArrayBuffer(buffer: ArrayBuffer): boolean {
  if (ARRAY_BUFFER_DETACHED) {
    try {
      if (ARRAY_BUFFER_DETACHED.call(buffer) === true) {
        return true;
      }
    } catch {
      return true;
    }
  }
  try {
    new Uint8Array(buffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function snapshotInputBytes(input: unknown): Uint8Array {
  if (
    ArrayBuffer.isView(input) &&
    TYPED_ARRAY_TO_STRING_TAG?.call(input) === 'Uint8Array'
  ) {
    const buffer = TYPED_ARRAY_BUFFER
      ? (TYPED_ARRAY_BUFFER.call(input) as ArrayBufferLike)
      : (input as Uint8Array).buffer;
    if (isArrayBuffer(buffer)) {
      if (isDetachedArrayBuffer(buffer)) {
        throw new Error('Publish check input buffer must not be detached.');
      }
    } else if (!isSharedArrayBuffer(buffer)) {
      throw new Error(
        'Publish check input must be a Uint8Array or ArrayBuffer.'
      );
    }
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET
      ? Number(TYPED_ARRAY_BYTE_OFFSET.call(input))
      : (input as Uint8Array).byteOffset;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH
      ? Number(TYPED_ARRAY_BYTE_LENGTH.call(input))
      : (input as Uint8Array).byteLength;
    const copy = new Uint8Array(byteLength);
    copy.set(new Uint8Array(buffer, byteOffset, byteLength));
    return copy;
  }
  if (isArrayBuffer(input)) {
    if (isDetachedArrayBuffer(input)) {
      throw new Error('Publish check input buffer must not be detached.');
    }
    const view = new Uint8Array(input);
    const copy = new Uint8Array(view.byteLength);
    copy.set(view);
    return copy;
  }
  if (isSharedArrayBuffer(input)) {
    const view = new Uint8Array(input);
    const copy = new Uint8Array(view.byteLength);
    copy.set(view);
    return copy;
  }
  throw new Error('Publish check input must be a Uint8Array or ArrayBuffer.');
}

function safeReportValue(value: string | undefined): string | undefined {
  if (value && matchSecretsWithControlSeparators(value).length === 0)
    return value;
  return undefined;
}

function relativePathProblem(value: string): string | undefined {
  if (value.length === 0) return 'empty';
  if (PATH_CONTROLS.test(value)) return 'control';
  if (value !== value.trim()) return 'whitespace';
  if (
    value.startsWith('/') ||
    value.startsWith('~') ||
    value.startsWith('\\') ||
    /^[A-Za-z]:/u.test(value)
  ) {
    return 'absolute';
  }
  if (value.split(/[\\/]/u).some((part) => part === '' || part === '..')) {
    return 'parent';
  }
  return undefined;
}

function citationHeader(text: string): string | undefined {
  const normalized = text.replace(/\r\n/gu, '\n').replace(/\r/gu, '\n');
  const splitAt = normalized.indexOf('\n\n');
  if (splitAt <= 0) return undefined;
  const header = normalized.slice(0, splitAt);
  const lines = header.split('\n');
  if (
    lines.length === 0 ||
    lines.some((line) => !/^(?:source|locator|when|agent): \S/u.test(line))
  ) {
    return undefined;
  }
  return header;
}

function nonChunkPayload(object: KnowledgeObjectV1): unknown {
  const { bytes } = object;
  const initial = bytes[0];
  // CBOR major types 2–5 cover byte strings, text strings, arrays, and maps.
  // Decode the full canonical metadata payload so text and bytes stay typed.
  if (object.kind === 'metadata' && initial >= 0x40 && initial < 0xc0) {
    try {
      return decodeCanonicalCbor(bytes);
    } catch {
      // UTF-8 metadata can share the same initial byte. Check plain text next.
    }
  }

  const text = decodePublishText(bytes);
  if (text === undefined) return undefined;
  // Migrated claims and agents, and some metadata producers, store JSON.
  const first = text.trimStart()[0];
  if (first === '{' || first === '[' || first === '"') {
    try {
      return JSON.parse(text) as unknown;
    } catch {
      // Standalone source and metadata text can also start with punctuation.
    }
  }
  return text;
}

function decodePublishText(bytes: Uint8Array): string | undefined {
  if (typeof TextDecoder === 'function') {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      return undefined;
    }
  }
  const text = getTextDecoder().decode(bytes);
  const encoded = getTextEncoder().encode(text);
  if (
    encoded.length === bytes.length &&
    encoded.every((byte, i) => byte === bytes[i])
  ) {
    return text;
  }
  return undefined;
}

function* stringsIn(root: unknown, includeKeys = false): Generator<string> {
  const pending = [root];
  while (pending.length > 0) {
    const value = pending.pop();
    if (typeof value === 'string') {
      yield value;
    } else if (Array.isArray(value)) {
      for (let i = value.length - 1; i >= 0; i--) pending.push(value[i]);
    } else if (
      value &&
      typeof value === 'object' &&
      !ArrayBuffer.isView(value)
    ) {
      const entries = Object.entries(value);
      for (let i = entries.length - 1; i >= 0; i--) {
        const [key, child] = entries[i];
        pending.push(child);
        if (includeKeys) pending.push(key);
      }
    }
  }
}
