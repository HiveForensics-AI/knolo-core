import { constants as fsConstants } from 'node:fs';
import { lstat, open } from 'node:fs/promises';
import path from 'node:path';
import { types } from 'node:util';
import {
  DEFAULT_MAX_AUDIT_BYTES,
  DEFAULT_MAX_AUDIT_RECORDS,
  DEFAULT_MAX_EXCERPT_BYTES,
  DEFAULT_MAX_HITS,
  DEFAULT_MAX_IMAGE_BYTES,
  DEFAULT_MAX_QUERY_BYTES,
  KnoloPluginError,
  type KnoloPluginConfig,
} from '@knolo/tools';
import * as z from 'zod/v4';

const ID_PATTERN = /^[a-zA-Z0-9_.-]+$/;
const SHA256_PATTERN = /^[a-f0-9]{64}$/;
const ROOT_PATTERN = /^sha256-[a-f0-9]{64}$/;
const UTF8 = new TextDecoder('utf-8', { fatal: true });
const MAX_CONFIG_BYTES = 1024 * 1024;
const CONFIG_READ_CHUNK_BYTES = 65536;
const MAX_CONFIG_DEPTH = 16;
const MAX_CONFIG_NODES = 10_000;
const MAX_CONFIG_KEYS = 1_000;
const MAX_CONFIG_ARRAY_LENGTH = 10_000;

const REFLECT_APPLY = Reflect.apply;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const WEAK_REF_DEREF = WeakRef.prototype.deref;
const FINALIZATION_UNREGISTER = FinalizationRegistry.prototype.unregister;
const URL_HREF_GET = Object.getOwnPropertyDescriptor(
  URL.prototype,
  'href'
)?.get;
const URL_SEARCH_PARAMS_HAS = URLSearchParams.prototype.has;
const PROBE_TOKEN = Object.freeze({});
const WELL_KNOWN_SYMBOLS: ReadonlySet<symbol> = new Set(
  Object.getOwnPropertyNames(Symbol)
    .map((key) => (Symbol as unknown as Record<string, unknown>)[key])
    .filter((value): value is symbol => typeof value === 'symbol')
);

function resolveDomExceptionGetter(): (() => unknown) | undefined {
  if (typeof DOMException !== 'function' || !DOMException.prototype) {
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
  for (const prop of ['name', 'message', 'code'] as const) {
    try {
      const getter = Object.getOwnPropertyDescriptor(
        DOMException.prototype,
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
      let threwOnNullProto = false;
      try {
        REFLECT_APPLY(getter, Object.create(null), []);
      } catch {
        threwOnNullProto = true;
      }
      if (!threwOnNullProto) continue;
      REFLECT_APPLY(getter, strippedNull, []);
      REFLECT_APPLY(getter, strippedObj, []);
      return getter;
    } catch {
      // Try next candidate getter.
    }
  }
  return undefined;
}

function resolveDomExceptionBrandSymbols(): readonly symbol[] {
  if (typeof DOMException !== 'function') return [];
  try {
    const sample = new DOMException('');
    return Object.getOwnPropertySymbols(sample).filter(
      (sym) => !WELL_KNOWN_SYMBOLS.has(sym)
    );
  } catch {
    return [];
  }
}

const DOM_EXCEPTION_GETTER = resolveDomExceptionGetter();
const DOM_EXCEPTION_BRAND_SYMBOLS = resolveDomExceptionBrandSymbols();

const identifierSchema = z
  .string()
  .regex(ID_PATTERN)
  .refine((value) => value !== '.' && value !== '..', {
    message: 'Identifier must not be "." or "..".',
  });

const karMountSchema = z
  .object({
    graphPath: z.string().min(1),
    graphSha256: z.string().regex(SHA256_PATTERN),
  })
  .strict();

const mountSchema = z
  .object({
    id: identifierSchema,
    path: z.string().min(1),
    sha256: z.string().regex(SHA256_PATTERN),
    stateRoot: z.string().regex(ROOT_PATTERN),
    policyPath: z.string().min(1),
    agents: z.array(identifierSchema).min(1),
    principal: z.string().min(1),
    kar: karMountSchema.optional(),
    kite: z.object({}).strict().optional(),
    builtAt: z.string().min(1).optional(),
    sourceDigest: z.string().regex(SHA256_PATTERN).optional(),
    sourceRoots: z.array(z.string().min(1)).min(1).optional(),
  })
  .strict();

export const knoloOpenAIAgentsConfigSchema = z
  .object({
    agentId: identifierSchema.default('mcp'),
    // Only the MCP server uses sessionId and autoRebuild. They are accepted so
    // that one knolo-mcp.json works for both.
    sessionId: z.string().min(1).max(256).optional(),
    autoRebuild: z
      .object({
        command: z.string().min(1),
        args: z.array(z.string()).min(1),
        timeoutMs: z.number().int().min(1).max(600_000).optional(),
      })
      .strict()
      .optional(),
    grokHome: z.string().min(1).optional(),
    auditDir: z.string().min(1),
    mounts: z.array(mountSchema).min(1),
    maxImageBytes: z
      .number()
      .int()
      .min(1)
      .max(512 * 1024 * 1024)
      .default(DEFAULT_MAX_IMAGE_BYTES),
    maxHits: z.number().int().min(1).max(1000).default(DEFAULT_MAX_HITS),
    maxExcerptBytes: z
      .number()
      .int()
      .min(1)
      .max(64 * 1024)
      .default(DEFAULT_MAX_EXCERPT_BYTES),
    maxQueryBytes: z
      .number()
      .int()
      .min(1)
      .max(16 * 1024)
      .default(DEFAULT_MAX_QUERY_BYTES),
    maxAuditRecords: z
      .number()
      .int()
      .min(1)
      .max(1_000_000)
      .default(DEFAULT_MAX_AUDIT_RECORDS),
    maxAuditBytes: z
      .number()
      .int()
      .min(1)
      .max(1024 * 1024 * 1024)
      .default(DEFAULT_MAX_AUDIT_BYTES),
  })
  .strict()
  .superRefine((config, context) => {
    const rejectNul = (
      value: string,
      issuePath: (string | number)[],
      label: string
    ): void => {
      if (value.includes('\0')) {
        context.addIssue({
          code: 'custom',
          path: issuePath,
          message: `${label} must not contain NUL bytes.`,
        });
      }
    };
    rejectNul(config.auditDir, ['auditDir'], 'auditDir');
    if (!path.isAbsolute(config.auditDir)) {
      context.addIssue({
        code: 'custom',
        path: ['auditDir'],
        message: 'auditDir must be an absolute path.',
      });
    }
    if (config.grokHome) {
      rejectNul(config.grokHome, ['grokHome'], 'grokHome');
      if (!path.isAbsolute(config.grokHome)) {
        context.addIssue({
          code: 'custom',
          path: ['grokHome'],
          message: 'grokHome must be an absolute path.',
        });
      }
    }
    const seenMountIds = new Set<string>();
    config.mounts.forEach((mount, index) => {
      if (seenMountIds.has(mount.id)) {
        context.addIssue({
          code: 'custom',
          path: ['mounts', index, 'id'],
          message: `Duplicate mount id: ${mount.id}.`,
        });
      } else {
        seenMountIds.add(mount.id);
      }
      rejectNul(mount.path, ['mounts', index, 'path'], 'mount path');
      if (!path.isAbsolute(mount.path)) {
        context.addIssue({
          code: 'custom',
          path: ['mounts', index, 'path'],
          message: 'mount path must be an absolute path.',
        });
      }
      rejectNul(
        mount.policyPath,
        ['mounts', index, 'policyPath'],
        'policyPath'
      );
      if (!path.isAbsolute(mount.policyPath)) {
        context.addIssue({
          code: 'custom',
          path: ['mounts', index, 'policyPath'],
          message: 'policyPath must be an absolute path.',
        });
      }
      rejectNul(mount.principal, ['mounts', index, 'principal'], 'principal');
      if (mount.builtAt) {
        rejectNul(mount.builtAt, ['mounts', index, 'builtAt'], 'builtAt');
      }
      if (mount.kar) {
        rejectNul(
          mount.kar.graphPath,
          ['mounts', index, 'kar', 'graphPath'],
          'graphPath'
        );
        if (!path.isAbsolute(mount.kar.graphPath)) {
          context.addIssue({
            code: 'custom',
            path: ['mounts', index, 'kar', 'graphPath'],
            message: 'graphPath must be an absolute path.',
          });
        }
      }
      mount.sourceRoots?.forEach((root, rootIndex) => {
        rejectNul(
          root,
          ['mounts', index, 'sourceRoots', rootIndex],
          'source root'
        );
        if (!path.isAbsolute(root)) {
          context.addIssue({
            code: 'custom',
            path: ['mounts', index, 'sourceRoots', rootIndex],
            message: 'source root must be an absolute path.',
          });
        }
      });
    });
  });

export type KnoloOpenAIAgentsConfig = z.infer<
  typeof knoloOpenAIAgentsConfigSchema
>;

function invalidConfig(detail: string): KnoloPluginError {
  return new KnoloPluginError(
    'IMAGE_INVALID',
    `Knolo config is invalid: ${detail}`
  );
}

function safeErrorMessage(error: unknown): string {
  try {
    if (error instanceof Error && typeof error.message === 'string') {
      return error.message;
    }
  } catch {
    return 'unknown error';
  }
  return 'unknown error';
}

function errnoCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  try {
    const code = (error as { code?: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  } catch {
    return undefined;
  }
}

function hasBuiltinBrand(value: object): boolean {
  try {
    if (ARRAY_IS_ARRAY(value)) return true;
    if (ArrayBuffer.isView(value)) return true;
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
      types.isAnyArrayBuffer(value) ||
      types.isArrayBufferView(value) ||
      types.isArgumentsObject(value) ||
      types.isGeneratorObject(value) ||
      types.isMapIterator(value) ||
      types.isSetIterator(value) ||
      types.isModuleNamespaceObject(value) ||
      types.isCryptoKey(value) ||
      types.isKeyObject(value) ||
      types.isExternal(value)
    ) {
      return true;
    }
    if (value instanceof Error) return true;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  try {
    REFLECT_APPLY(WEAK_REF_DEREF, value, []);
    return true;
  } catch {
    // Not a WeakRef.
  }
  try {
    REFLECT_APPLY(FINALIZATION_UNREGISTER, value, [PROBE_TOKEN]);
    return true;
  } catch {
    // Not a FinalizationRegistry.
  }
  if (URL_HREF_GET) {
    try {
      REFLECT_APPLY(URL_HREF_GET, value, []);
      return true;
    } catch {
      // Not a URL.
    }
  }
  try {
    REFLECT_APPLY(URL_SEARCH_PARAMS_HAS, value, ['']);
    return true;
  } catch {
    // Not a URLSearchParams.
  }
  if (DOM_EXCEPTION_GETTER) {
    try {
      REFLECT_APPLY(DOM_EXCEPTION_GETTER, value, []);
      return true;
    } catch {
      // Not a DOMException.
    }
  }
  for (const sym of DOM_EXCEPTION_BRAND_SYMBOLS) {
    try {
      if (REFLECT_APPLY(HAS_OWN, value, [sym])) {
        return true;
      }
    } catch {
      return true;
    }
  }
  return false;
}

function snapshotConfigValue(
  value: unknown,
  ancestors: Set<object>,
  depth: number,
  budget: { nodes: number }
): unknown {
  if (
    value === null ||
    value === undefined ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || Object.is(value, -0)) {
      throw invalidConfig(
        'numeric fields must be finite non-negative-zero numbers.'
      );
    }
    return value;
  }
  if (typeof value !== 'object') {
    throw invalidConfig('unsupported value type.');
  }
  if (depth > MAX_CONFIG_DEPTH) {
    throw invalidConfig('config nesting depth exceeds limit.');
  }
  budget.nodes += 1;
  if (budget.nodes > MAX_CONFIG_NODES) {
    throw invalidConfig('config object exceeds node limit.');
  }
  if (ancestors.has(value)) {
    throw invalidConfig('cyclic object graphs are not allowed.');
  }

  let isArr: boolean;
  try {
    isArr = ARRAY_IS_ARRAY(value);
  } catch {
    throw invalidConfig('config input is not accessible.');
  }

  ancestors.add(value);
  try {
    if (isArr) {
      let proto: unknown;
      let hasProtoOwn = false;
      let hasTagOwn = false;
      let len: unknown;
      try {
        proto = Object.getPrototypeOf(value);
        hasProtoOwn = REFLECT_APPLY(HAS_OWN, value, ['__proto__']);
        hasTagOwn = REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag]);
        len = (value as unknown[]).length;
      } catch {
        throw invalidConfig('config array is not accessible.');
      }
      if (proto !== Array.prototype || hasTagOwn) {
        throw invalidConfig('config arrays must be plain arrays.');
      }
      if (hasProtoOwn) {
        throw invalidConfig('must not contain an own __proto__ property.');
      }
      if (
        typeof len !== 'number' ||
        !Number.isSafeInteger(len) ||
        len < 0 ||
        Object.is(len, -0)
      ) {
        throw invalidConfig('config array has an invalid length.');
      }
      if (len > MAX_CONFIG_ARRAY_LENGTH) {
        throw invalidConfig('config array exceeds maximum length.');
      }
      const out: unknown[] = [];
      for (let index = 0; index < len; index += 1) {
        let present: boolean;
        let element: unknown;
        try {
          present = REFLECT_APPLY(HAS_OWN, value, [index]);
          element = present ? (value as unknown[])[index] : undefined;
        } catch {
          throw invalidConfig('config array element is not accessible.');
        }
        if (!present) {
          throw invalidConfig('sparse arrays are not allowed.');
        }
        out.push(snapshotConfigValue(element, ancestors, depth + 1, budget));
      }
      let endLen: unknown;
      try {
        endLen = (value as unknown[]).length;
      } catch {
        throw invalidConfig('config array is not accessible.');
      }
      if (!Object.is(endLen, len)) {
        throw invalidConfig('config array length changed during validation.');
      }
      return out;
    }

    let proto: unknown;
    let hasProtoOwn = false;
    try {
      proto = Object.getPrototypeOf(value);
      hasProtoOwn = REFLECT_APPLY(HAS_OWN, value, ['__proto__']);
    } catch {
      throw invalidConfig('config object is not accessible.');
    }
    if (proto !== Object.prototype && proto !== null) {
      throw invalidConfig('config objects must be plain objects.');
    }
    if (hasBuiltinBrand(value)) {
      throw invalidConfig('config objects must be plain objects.');
    }
    if (hasProtoOwn) {
      throw invalidConfig('must not contain an own __proto__ property.');
    }

    let keys: string[];
    try {
      keys = Object.keys(value);
    } catch {
      throw invalidConfig('config object keys are not accessible.');
    }
    if (keys.length > MAX_CONFIG_KEYS) {
      throw invalidConfig('config object exceeds key limit.');
    }
    const out: Record<string, unknown> = {};
    for (const key of keys) {
      if (key === '__proto__') {
        throw invalidConfig('must not contain an own __proto__ property.');
      }
      let prop: unknown;
      try {
        prop = (value as Record<string, unknown>)[key];
      } catch {
        throw invalidConfig(`property "${key}" is not accessible.`);
      }
      const cloned = snapshotConfigValue(prop, ancestors, depth + 1, budget);
      Object.defineProperty(out, key, {
        value: cloned,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return out;
  } finally {
    ancestors.delete(value);
  }
}

function snapshotConfigRoot(input: unknown): Record<string, unknown> {
  if (input === null || typeof input !== 'object') {
    throw invalidConfig('config: expected object.');
  }
  let isArr: boolean;
  try {
    isArr = ARRAY_IS_ARRAY(input);
  } catch {
    throw invalidConfig('config input is not accessible.');
  }
  if (isArr) {
    throw invalidConfig('config: expected object.');
  }
  return snapshotConfigValue(input, new Set<object>(), 0, {
    nodes: 0,
  }) as Record<string, unknown>;
}

export function parseKnoloOpenAIAgentsConfig(
  input: unknown
): KnoloOpenAIAgentsConfig {
  const snapshot = snapshotConfigRoot(input);
  let parsed: ReturnType<typeof knoloOpenAIAgentsConfigSchema.safeParse>;
  try {
    parsed = knoloOpenAIAgentsConfigSchema.safeParse(snapshot);
  } catch {
    throw invalidConfig('config input is not accessible.');
  }
  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((issue) => {
        const place = issue.path.length ? issue.path.join('.') : 'config';
        return `${place}: ${issue.message}`;
      })
      .join('; ');
    throw invalidConfig(detail);
  }
  return parsed.data;
}

export function knoloPluginConfig(
  config: KnoloOpenAIAgentsConfig
): KnoloPluginConfig {
  return {
    ...(config.grokHome ? { grokHome: config.grokHome } : {}),
    mounts: config.mounts.map((mount) => ({
      id: mount.id,
      path: mount.path,
      sha256: mount.sha256,
      stateRoot: mount.stateRoot,
      policyPath: mount.policyPath,
      agents: [...mount.agents],
      principal: mount.principal,
      ...(mount.kite ? { kite: true as const } : {}),
      ...(mount.builtAt ? { builtAt: mount.builtAt } : {}),
      ...(mount.sourceDigest ? { sourceDigest: mount.sourceDigest } : {}),
      ...(mount.sourceRoots ? { sourceRoots: [...mount.sourceRoots] } : {}),
    })),
    auditDir: config.auditDir,
    maxImageBytes: config.maxImageBytes,
    maxHits: config.maxHits,
    maxExcerptBytes: config.maxExcerptBytes,
    maxQueryBytes: config.maxQueryBytes,
    maxAuditRecords: config.maxAuditRecords,
    maxAuditBytes: config.maxAuditBytes,
  };
}

async function readConfigFileBounded(filePath: string): Promise<Buffer> {
  let handle: Awaited<ReturnType<typeof open>> | undefined;
  try {
    const preStat = await lstat(filePath, { bigint: true });
    if (preStat.isSymbolicLink()) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'Knolo config path must not be a symbolic link.'
      );
    }
    if (!preStat.isFile()) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'Knolo config path must be a regular file.'
      );
    }
    if (preStat.size > BigInt(MAX_CONFIG_BYTES)) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `Knolo config exceeds ${MAX_CONFIG_BYTES} bytes.`
      );
    }
    const openFlags =
      fsConstants.O_RDONLY |
      (fsConstants.O_NOFOLLOW ?? 0) |
      (fsConstants.O_NONBLOCK ?? 0);
    try {
      handle = await open(filePath, openFlags);
    } catch (error) {
      if (errnoCode(error) === 'ELOOP') {
        throw new KnoloPluginError(
          'IMAGE_INVALID',
          'Knolo config path must not be a symbolic link.'
        );
      }
      throw error;
    }
    const fdStat = await handle.stat({ bigint: true });
    if (!fdStat.isFile()) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'Knolo config path must be a regular file.'
      );
    }
    if (fdStat.dev !== preStat.dev || fdStat.ino !== preStat.ino) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'Knolo config file changed during open.'
      );
    }
    if (fdStat.size > BigInt(MAX_CONFIG_BYTES)) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `Knolo config exceeds ${MAX_CONFIG_BYTES} bytes.`
      );
    }
    if (!fsConstants.O_NOFOLLOW) {
      const postStat = await lstat(filePath, { bigint: true });
      if (
        postStat.isSymbolicLink() ||
        !postStat.isFile() ||
        postStat.dev !== fdStat.dev ||
        postStat.ino !== fdStat.ino
      ) {
        throw new KnoloPluginError(
          'IMAGE_INVALID',
          'Knolo config path must not be a symbolic link or change during open.'
        );
      }
    }
    const chunks: Buffer[] = [];
    let total = 0;
    while (true) {
      const remaining = MAX_CONFIG_BYTES - total + 1;
      const want = Math.min(CONFIG_READ_CHUNK_BYTES, remaining);
      const chunk = Buffer.alloc(want);
      const { bytesRead } = await handle.read(chunk, 0, want, null);
      if (bytesRead === 0) break;
      total += bytesRead;
      if (total > MAX_CONFIG_BYTES) {
        throw new KnoloPluginError(
          'IMAGE_INVALID',
          `Knolo config exceeds ${MAX_CONFIG_BYTES} bytes.`
        );
      }
      chunks.push(
        bytesRead === chunk.length
          ? chunk
          : Buffer.from(chunk.subarray(0, bytesRead))
      );
    }
    return Buffer.concat(chunks, total);
  } catch (error) {
    if (error instanceof KnoloPluginError) throw error;
    throw new KnoloPluginError(
      'IMAGE_UNAVAILABLE',
      `Could not read Knolo config: ${safeErrorMessage(error)}`
    );
  } finally {
    await handle?.close();
  }
}

export async function loadKnoloOpenAIAgentsConfigFile(
  filePath: string
): Promise<KnoloOpenAIAgentsConfig> {
  if (typeof filePath !== 'string' || filePath.length === 0) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Knolo config path must be absolute.'
    );
  }
  if (filePath.includes('\0')) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Knolo config path must not contain NUL bytes.'
    );
  }
  if (!path.isAbsolute(filePath)) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Knolo config path must be absolute.'
    );
  }
  const raw = await readConfigFileBounded(filePath);
  let text: string;
  try {
    text = UTF8.decode(raw);
  } catch {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'Knolo config is not valid UTF-8.'
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'Knolo config is not valid JSON.'
    );
  }
  return parseKnoloOpenAIAgentsConfig(parsed);
}
