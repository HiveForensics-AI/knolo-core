import { constants as fsConstants } from 'node:fs';
import { open } from 'node:fs/promises';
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
import { MAX_REBUILD_TIMEOUT_MS } from './auto-rebuild.js';

const ID_PATTERN = /^[a-zA-Z0-9_.-]+$/;
const SHA256_PATTERN = /^[a-f0-9]{64}$/;
const ROOT_PATTERN = /^sha256-[a-f0-9]{64}$/;

const REFLECT_APPLY = Reflect.apply;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJECT_TO_STRING = Object.prototype.toString;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const URL_HREF =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const URL_SEARCH_PARAMS_TO_STRING =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.toString
    : undefined;
const ABORT_SIGNAL_ABORTED =
  typeof AbortSignal === 'function'
    ? Object.getOwnPropertyDescriptor(AbortSignal.prototype, 'aborted')?.get
    : undefined;
const ABORT_CONTROLLER_SIGNAL =
  typeof AbortController === 'function'
    ? Object.getOwnPropertyDescriptor(AbortController.prototype, 'signal')?.get
    : undefined;
const BLOB_SIZE =
  typeof Blob === 'function'
    ? Object.getOwnPropertyDescriptor(Blob.prototype, 'size')?.get
    : undefined;
const TEXT_ENCODER_ENCODING =
  typeof TextEncoder === 'function'
    ? Object.getOwnPropertyDescriptor(TextEncoder.prototype, 'encoding')?.get
    : undefined;
const TEXT_DECODER_ENCODING =
  typeof TextDecoder === 'function'
    ? Object.getOwnPropertyDescriptor(TextDecoder.prototype, 'encoding')?.get
    : undefined;
const DOM_EXCEPTION_NAME =
  typeof DOMException === 'function'
    ? Object.getOwnPropertyDescriptor(DOMException.prototype, 'name')?.get
    : undefined;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

const MAX_CONFIG_SCAN_DEPTH = 64;
const MAX_CONFIG_SCAN_NODES = 100_000;

function hasOwn(value: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(HAS_OWN, value, [key]);
}

function definePlainProperty(
  target: object,
  key: PropertyKey,
  value: unknown
): void {
  const descriptor = Object.create(null) as PropertyDescriptor;
  descriptor.value = value;
  descriptor.enumerable = true;
  descriptor.writable = true;
  descriptor.configurable = true;
  Object.defineProperty(target, key, descriptor);
}

function isCrossRealmObjectPrototype(proto: object): boolean {
  try {
    if (Object.getPrototypeOf(proto) !== null) return false;
    if (hasOwn(proto, Symbol.toStringTag)) return false;
    const ctorDesc = Object.getOwnPropertyDescriptor(proto, 'constructor');
    if (
      !ctorDesc ||
      !hasOwn(ctorDesc, 'value') ||
      typeof ctorDesc.value !== 'function'
    ) {
      return false;
    }
    const ctor = ctorDesc.value;
    const ctorProtoDesc = Object.getOwnPropertyDescriptor(ctor, 'prototype');
    if (
      !ctorProtoDesc ||
      !hasOwn(ctorProtoDesc, 'value') ||
      ctorProtoDesc.value !== proto
    ) {
      return false;
    }
    const fnProto = Object.getPrototypeOf(ctor);
    if (!fnProto || Object.getPrototypeOf(fnProto) !== proto) {
      return false;
    }
    const toStringDesc = Object.getOwnPropertyDescriptor(proto, 'toString');
    const hasOwnDesc = Object.getOwnPropertyDescriptor(proto, 'hasOwnProperty');
    return (
      Boolean(
        toStringDesc &&
        hasOwn(toStringDesc, 'value') &&
        typeof toStringDesc.value === 'function'
      ) &&
      Boolean(
        hasOwnDesc &&
        hasOwn(hasOwnDesc, 'value') &&
        typeof hasOwnDesc.value === 'function'
      )
    );
  } catch {
    return false;
  }
}

function hasExoticBrand(value: object): boolean {
  try {
    if (
      types.isNativeError(value) ||
      types.isPromise(value) ||
      types.isDate(value) ||
      types.isRegExp(value) ||
      types.isMap(value) ||
      types.isSet(value) ||
      types.isWeakMap(value) ||
      types.isWeakSet(value) ||
      types.isMapIterator(value) ||
      types.isSetIterator(value) ||
      types.isAnyArrayBuffer(value) ||
      types.isArrayBufferView(value) ||
      types.isBoxedPrimitive(value) ||
      types.isArgumentsObject(value) ||
      types.isModuleNamespaceObject(value) ||
      types.isGeneratorObject(value) ||
      types.isExternal(value)
    ) {
      return true;
    }
    if (hasOwn(value, Symbol.toStringTag)) return true;
    if (REFLECT_APPLY(OBJECT_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    /* not Promise */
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
    URL_HREF,
    URL_SEARCH_PARAMS_TO_STRING,
    ABORT_SIGNAL_ABORTED,
    ABORT_CONTROLLER_SIGNAL,
    BLOB_SIZE,
    TEXT_ENCODER_ENCODING,
    TEXT_DECODER_ENCODING,
    DOM_EXCEPTION_NAME,
  ]) {
    if (!fn) continue;
    try {
      REFLECT_APPLY(fn, value, []);
      return true;
    } catch {
      /* not Web API built-in */
    }
  }
  return false;
}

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

export const knoloMcpConfigSchema = z
  .object({
    agentId: identifierSchema.default('mcp'),
    sessionId: z.string().min(1).max(256).optional(),
    autoRebuild: z
      .object({
        command: z.string().min(1),
        args: z.array(z.string()).min(1),
        timeoutMs: z
          .number()
          .int()
          .min(1)
          .max(MAX_REBUILD_TIMEOUT_MS)
          .optional(),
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
    if (config.autoRebuild) {
      rejectNul(
        config.autoRebuild.command,
        ['autoRebuild', 'command'],
        'autoRebuild.command'
      );
      config.autoRebuild.args.forEach((arg, argIndex) => {
        rejectNul(
          arg,
          ['autoRebuild', 'args', argIndex],
          `autoRebuild.args[${argIndex}]`
        );
      });
    }
    const seenMountIds = new Set<string>();
    config.mounts.forEach((mount, index) => {
      if (seenMountIds.has(mount.id)) {
        context.addIssue({
          code: 'custom',
          path: ['mounts', index, 'id'],
          message: `Duplicate mount id "${mount.id}".`,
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

export type KnoloMcpConfig = z.infer<typeof knoloMcpConfigSchema>;

function snapshotAndValidateConfigInput(
  value: unknown,
  seen: Set<object>,
  depth: number,
  state: { visited: number }
): unknown {
  if (depth > MAX_CONFIG_SCAN_DEPTH) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'Knolo MCP config is invalid: exceeds maximum nesting depth.'
    );
  }
  state.visited += 1;
  if (state.visited > MAX_CONFIG_SCAN_NODES) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'Knolo MCP config is invalid: exceeds maximum node limit.'
    );
  }
  if (value === null || value === undefined) {
    return value;
  }
  const kind = typeof value;
  if (kind === 'string' || kind === 'boolean') {
    return value;
  }
  if (kind === 'number') {
    if (!Number.isFinite(value as number) || Object.is(value, -0)) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'Knolo MCP config is invalid: non-canonical number.'
      );
    }
    return value;
  }
  if (kind !== 'object') {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'Knolo MCP config is invalid: unsupported value type.'
    );
  }
  const obj = value as object;
  if (seen.has(obj)) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'Knolo MCP config is invalid: circular reference.'
    );
  }
  let isArr = false;
  try {
    isArr = Array.isArray(obj);
  } catch {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'Knolo MCP config is invalid: value could not be inspected.'
    );
  }
  if (isArr) {
    const arr = obj as unknown[];
    let len: unknown;
    try {
      len = arr.length;
    } catch {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'Knolo MCP config is invalid: array length could not be read.'
      );
    }
    if (
      typeof len !== 'number' ||
      !Number.isSafeInteger(len) ||
      len < 0 ||
      Object.is(len, -0) ||
      len > MAX_CONFIG_SCAN_NODES - state.visited
    ) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'Knolo MCP config is invalid: invalid or oversized array.'
      );
    }
    let ownKeys: (string | symbol)[];
    try {
      ownKeys = Reflect.ownKeys(arr);
    } catch {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'Knolo MCP config is invalid: array could not be inspected.'
      );
    }
    if (ownKeys.length - 1 > MAX_CONFIG_SCAN_NODES - state.visited) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'Knolo MCP config is invalid: exceeds maximum node limit.'
      );
    }
    let indexCount = 0;
    for (const key of ownKeys) {
      if (typeof key === 'symbol') {
        throw new KnoloPluginError(
          'IMAGE_INVALID',
          'Knolo MCP config is invalid: symbol keys are not allowed.'
        );
      }
      if (key === 'length') continue;
      if (key === '__proto__') {
        throw new KnoloPluginError(
          'IMAGE_INVALID',
          'Knolo MCP config is invalid: must not contain an own __proto__ property.'
        );
      }
      const index = Number(key);
      if (
        !Number.isInteger(index) ||
        index < 0 ||
        index >= len ||
        String(index) !== key
      ) {
        throw new KnoloPluginError(
          'IMAGE_INVALID',
          'Knolo MCP config is invalid: arrays must not carry extra properties.'
        );
      }
      indexCount += 1;
    }
    if (indexCount !== len) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'Knolo MCP config is invalid: sparse arrays are not allowed.'
      );
    }
    seen.add(arr);
    try {
      const out: unknown[] = [];
      for (let index = 0; index < len; index += 1) {
        let hasEl = false;
        let el: unknown;
        try {
          hasEl = hasOwn(arr, index);
          el = hasEl ? arr[index] : undefined;
        } catch {
          throw new KnoloPluginError(
            'IMAGE_INVALID',
            'Knolo MCP config is invalid: array element could not be read.'
          );
        }
        if (!hasEl) {
          throw new KnoloPluginError(
            'IMAGE_INVALID',
            'Knolo MCP config is invalid: sparse arrays are not allowed.'
          );
        }
        out.push(snapshotAndValidateConfigInput(el, seen, depth + 1, state));
      }
      try {
        if (!Object.is(arr.length, len)) {
          throw new KnoloPluginError(
            'IMAGE_INVALID',
            'Knolo MCP config is invalid: array length changed during read.'
          );
        }
      } catch (error) {
        if (error instanceof KnoloPluginError) throw error;
        throw new KnoloPluginError(
          'IMAGE_INVALID',
          'Knolo MCP config is invalid: array length could not be read.'
        );
      }
      return out;
    } finally {
      seen.delete(arr);
    }
  }
  let proto: unknown;
  try {
    proto = Object.getPrototypeOf(obj);
  } catch {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'Knolo MCP config is invalid: object could not be inspected.'
    );
  }
  if (
    proto !== Object.prototype &&
    proto !== null &&
    !(typeof proto === 'object' && isCrossRealmObjectPrototype(proto))
  ) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'Knolo MCP config is invalid: expected plain object.'
    );
  }
  if (hasExoticBrand(obj)) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'Knolo MCP config is invalid: expected plain object.'
    );
  }
  let ownKeys: (string | symbol)[];
  try {
    ownKeys = Reflect.ownKeys(obj);
  } catch {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'Knolo MCP config is invalid: object could not be inspected.'
    );
  }
  if (ownKeys.length > MAX_CONFIG_SCAN_NODES - state.visited) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'Knolo MCP config is invalid: exceeds maximum node limit.'
    );
  }
  for (const key of ownKeys) {
    if (typeof key === 'symbol') {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'Knolo MCP config is invalid: symbol keys are not allowed.'
      );
    }
    if (key === '__proto__') {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'Knolo MCP config is invalid: must not contain an own __proto__ property.'
      );
    }
  }
  seen.add(obj);
  try {
    const out: Record<string, unknown> = {};
    const record = obj as Record<string, unknown>;
    for (const key of ownKeys as string[]) {
      let desc: PropertyDescriptor | undefined;
      let fieldVal: unknown;
      try {
        desc = Object.getOwnPropertyDescriptor(record, key);
        if (!desc || !desc.enumerable) continue;
        fieldVal = record[key];
      } catch {
        throw new KnoloPluginError(
          'IMAGE_INVALID',
          'Knolo MCP config is invalid: property could not be read.'
        );
      }
      definePlainProperty(
        out,
        key,
        snapshotAndValidateConfigInput(fieldVal, seen, depth + 1, state)
      );
    }
    return out;
  } finally {
    seen.delete(obj);
  }
}

export function parseKnoloMcpConfig(input: unknown): KnoloMcpConfig {
  const sanitized = snapshotAndValidateConfigInput(
    input,
    new Set<object>(),
    0,
    {
      visited: 0,
    }
  );
  let parsed: ReturnType<typeof knoloMcpConfigSchema.safeParse>;
  try {
    parsed = knoloMcpConfigSchema.safeParse(sanitized);
  } catch {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'Knolo MCP config is invalid: failed schema validation.'
    );
  }
  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((issue) => {
        const place = issue.path.length ? issue.path.join('.') : 'config';
        return `${place}: ${issue.message}`;
      })
      .join('; ');
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `Knolo MCP config is invalid: ${detail}`
    );
  }
  return parsed.data;
}

export function knoloPluginConfig(config: KnoloMcpConfig): KnoloPluginConfig {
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

const MAX_MCP_CONFIG_BYTES = 1024 * 1024;
const MCP_CONFIG_CHUNK_BYTES = 65536;
const FATAL_UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });

export function configPathFromArgs(
  argv: readonly string[],
  env: NodeJS.ProcessEnv
): string {
  let isArr = false;
  try {
    isArr = Array.isArray(argv);
  } catch {
    isArr = false;
  }
  if (!isArr) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Knolo MCP argv must be an array of argument strings.'
    );
  }
  let fromFlag: string | undefined;
  let length: unknown;
  try {
    length = argv.length;
  } catch {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Knolo MCP argv must be an array of argument strings.'
    );
  }
  if (
    typeof length !== 'number' ||
    !Number.isSafeInteger(length) ||
    length < 0 ||
    Object.is(length, -0)
  ) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Knolo MCP argv must be an array of argument strings.'
    );
  }
  for (let index = 0; index < length; index += 1) {
    let hasArg = false;
    let arg: unknown;
    try {
      hasArg = hasOwn(argv, index);
      arg = hasArg ? argv[index] : undefined;
    } catch {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        'Knolo MCP argv must be an array of argument strings.'
      );
    }
    if (!hasArg || typeof arg !== 'string') {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        'Knolo MCP argv must be an array of argument strings.'
      );
    }
    if (arg === '--config') {
      if (fromFlag !== undefined) {
        throw new KnoloPluginError(
          'QUERY_INVALID',
          '--config may only be specified once.'
        );
      }
      let hasValue = false;
      let value: unknown;
      try {
        hasValue = hasOwn(argv, index + 1);
        value = hasValue ? argv[index + 1] : undefined;
      } catch {
        throw new KnoloPluginError(
          'QUERY_INVALID',
          '--config requires an absolute path.'
        );
      }
      if (
        !hasValue ||
        typeof value !== 'string' ||
        !value.trim() ||
        value.includes('\0') ||
        value === '-h' ||
        value.startsWith('--')
      ) {
        throw new KnoloPluginError(
          'QUERY_INVALID',
          '--config requires an absolute path.'
        );
      }
      fromFlag = value;
      index += 1;
      continue;
    }
    throw new KnoloPluginError('QUERY_INVALID', `Unknown argument ${arg}.`);
  }
  try {
    if (!Object.is(argv.length, length)) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        'Knolo MCP argv must be an array of argument strings.'
      );
    }
  } catch (error) {
    if (error instanceof KnoloPluginError) throw error;
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Knolo MCP argv must be an array of argument strings.'
    );
  }
  let envConfig: unknown;
  try {
    if (env && typeof env === 'object') {
      if (Array.isArray(env) || hasExoticBrand(env)) {
        throw new KnoloPluginError(
          'QUERY_INVALID',
          'Set --config or KNOLO_MCP_CONFIG to an absolute config path.'
        );
      }
      envConfig = hasOwn(env, 'KNOLO_MCP_CONFIG')
        ? env.KNOLO_MCP_CONFIG
        : undefined;
    }
  } catch (error) {
    if (error instanceof KnoloPluginError) throw error;
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Set --config or KNOLO_MCP_CONFIG to an absolute config path.'
    );
  }
  const selected = fromFlag ?? envConfig;
  if (
    typeof selected !== 'string' ||
    !selected.trim() ||
    selected.includes('\0')
  ) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Set --config or KNOLO_MCP_CONFIG to an absolute config path.'
    );
  }
  if (!path.isAbsolute(selected)) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Knolo MCP config path must be absolute.'
    );
  }
  return selected;
}

export async function loadKnoloMcpConfigFile(
  filePath: string
): Promise<KnoloMcpConfig> {
  if (
    typeof filePath !== 'string' ||
    !filePath.trim() ||
    filePath.includes('\0') ||
    !path.isAbsolute(filePath)
  ) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Knolo MCP config path must be absolute.'
    );
  }
  let bytes: Uint8Array;
  let handle: Awaited<ReturnType<typeof open>> | undefined;
  try {
    const openFlags = fsConstants.O_RDONLY | (fsConstants.O_NONBLOCK ?? 0);
    handle = await open(filePath, openFlags);
    const info = await handle.stat();
    if (!info.isFile()) {
      throw new KnoloPluginError(
        'IMAGE_UNAVAILABLE',
        'Could not read Knolo MCP config: path is not a regular file.'
      );
    }
    if (info.size > MAX_MCP_CONFIG_BYTES) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `Knolo MCP config exceeds the maximum size limit (${MAX_MCP_CONFIG_BYTES} bytes).`
      );
    }
    const chunks: Buffer[] = [];
    const scratch = Buffer.alloc(MCP_CONFIG_CHUNK_BYTES);
    let total = 0;
    while (true) {
      const want = Math.min(scratch.length, MAX_MCP_CONFIG_BYTES - total + 1);
      const { bytesRead } = await handle.read(scratch, 0, want, null);
      if (bytesRead === 0) break;
      total += bytesRead;
      if (total > MAX_MCP_CONFIG_BYTES) {
        throw new KnoloPluginError(
          'IMAGE_INVALID',
          `Knolo MCP config exceeds the maximum size limit (${MAX_MCP_CONFIG_BYTES} bytes).`
        );
      }
      chunks.push(Buffer.from(scratch.subarray(0, bytesRead)));
    }
    bytes = Buffer.concat(chunks, total);
  } catch (error) {
    if (error instanceof KnoloPluginError) throw error;
    if ((error as NodeJS.ErrnoException | null)?.code === 'EISDIR') {
      throw new KnoloPluginError(
        'IMAGE_UNAVAILABLE',
        'Could not read Knolo MCP config: path is not a regular file.'
      );
    }
    throw new KnoloPluginError(
      'IMAGE_UNAVAILABLE',
      `Could not read Knolo MCP config: ${
        error instanceof Error ? error.message : 'unknown error'
      }`
    );
  } finally {
    try {
      await handle?.close();
    } catch {
      // Ignore close errors after read completion or failure.
    }
  }
  let text: string;
  try {
    text = FATAL_UTF8_DECODER.decode(bytes);
  } catch {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'Knolo MCP config is not valid UTF-8.'
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'Knolo MCP config is not valid JSON.'
    );
  }
  return parseKnoloMcpConfig(parsed);
}
