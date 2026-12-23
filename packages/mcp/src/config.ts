import { constants as fsConstants } from 'node:fs';
import { open } from 'node:fs/promises';
import path from 'node:path';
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

function hasOwnProtoKey(root: unknown): boolean {
  const stack: unknown[] = [root];
  const seen = new Set<object>();
  while (stack.length > 0) {
    const current = stack.pop();
    if (typeof current !== 'object' || current === null) {
      continue;
    }
    if (seen.has(current)) {
      continue;
    }
    seen.add(current);
    if (Object.prototype.hasOwnProperty.call(current, '__proto__')) {
      return true;
    }
    if (Array.isArray(current)) {
      for (let index = 0; index < current.length; index += 1) {
        if (Object.prototype.hasOwnProperty.call(current, index)) {
          stack.push(current[index]);
        }
      }
      continue;
    }
    for (const key of Object.keys(current)) {
      stack.push((current as Record<string, unknown>)[key]);
    }
  }
  return false;
}

export function parseKnoloMcpConfig(input: unknown): KnoloMcpConfig {
  if (hasOwnProtoKey(input)) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'Knolo MCP config is invalid: must not contain an own __proto__ property.'
    );
  }
  const parsed = knoloMcpConfigSchema.safeParse(input);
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
  let length: number;
  try {
    length = argv.length;
  } catch {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Knolo MCP argv must be an array of argument strings.'
    );
  }
  for (let index = 0; index < length; index += 1) {
    let hasArg = false;
    let arg: unknown;
    try {
      hasArg = Object.prototype.hasOwnProperty.call(argv, index);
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
        `Unknown argument ${String(arg)}.`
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
        hasValue = Object.prototype.hasOwnProperty.call(argv, index + 1);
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
  let envConfig: unknown;
  try {
    envConfig =
      env &&
      typeof env === 'object' &&
      !Array.isArray(env) &&
      Object.prototype.hasOwnProperty.call(env, 'KNOLO_MCP_CONFIG')
        ? env.KNOLO_MCP_CONFIG
        : undefined;
  } catch {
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
        'IMAGE_INVALID',
        'Knolo MCP config path must be a regular file.'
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
    throw new KnoloPluginError(
      'IMAGE_UNAVAILABLE',
      `Could not read Knolo MCP config: ${
        error instanceof Error ? error.message : 'unknown error'
      }`
    );
  } finally {
    await handle?.close();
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
