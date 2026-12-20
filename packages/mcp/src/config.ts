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
    if (config.auditDir.includes('\0') || !path.isAbsolute(config.auditDir)) {
      context.addIssue({
        code: 'custom',
        path: ['auditDir'],
        message: 'auditDir must be an absolute path.',
      });
    }
    if (
      config.grokHome &&
      (config.grokHome.includes('\0') || !path.isAbsolute(config.grokHome))
    ) {
      context.addIssue({
        code: 'custom',
        path: ['grokHome'],
        message: 'grokHome must be an absolute path.',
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
      if (mount.path.includes('\0') || !path.isAbsolute(mount.path)) {
        context.addIssue({
          code: 'custom',
          path: ['mounts', index, 'path'],
          message: 'mount path must be an absolute path.',
        });
      }
      if (
        mount.policyPath.includes('\0') ||
        !path.isAbsolute(mount.policyPath)
      ) {
        context.addIssue({
          code: 'custom',
          path: ['mounts', index, 'policyPath'],
          message: 'policyPath must be an absolute path.',
        });
      }
      if (
        mount.kar &&
        (mount.kar.graphPath.includes('\0') ||
          !path.isAbsolute(mount.kar.graphPath))
      ) {
        context.addIssue({
          code: 'custom',
          path: ['mounts', index, 'kar', 'graphPath'],
          message: 'graphPath must be an absolute path.',
        });
      }
      mount.sourceRoots?.forEach((root, rootIndex) => {
        if (root.includes('\0') || !path.isAbsolute(root)) {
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

export function parseKnoloMcpConfig(input: unknown): KnoloMcpConfig {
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
      agents: mount.agents,
      principal: mount.principal,
      ...(mount.kite ? { kite: true as const } : {}),
      ...(mount.builtAt ? { builtAt: mount.builtAt } : {}),
      ...(mount.sourceDigest ? { sourceDigest: mount.sourceDigest } : {}),
      ...(mount.sourceRoots ? { sourceRoots: mount.sourceRoots } : {}),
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
const MAX_CONFIG_JSON_DEPTH = 32;
const CONFIG_READ_CHUNK_BYTES = 64 * 1024;
const FATAL_UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });

function assertBoundedJsonDepth(value: unknown, maxDepth: number): void {
  const stack: Array<{ node: unknown; depth: number }> = [
    { node: value, depth: 0 },
  ];
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (current.depth > maxDepth) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `Knolo MCP config exceeds maximum JSON nesting depth (${maxDepth}).`
      );
    }
    const { node, depth } = current;
    if (!node || typeof node !== 'object') continue;
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i += 1) {
        stack.push({ node: node[i], depth: depth + 1 });
      }
      continue;
    }
    for (const key of Object.keys(node as Record<string, unknown>)) {
      stack.push({
        node: (node as Record<string, unknown>)[key],
        depth: depth + 1,
      });
    }
  }
}

async function readRegularFileBounded(
  filePath: string,
  maxBytes: number
): Promise<Uint8Array> {
  let handle: Awaited<ReturnType<typeof open>> | undefined;
  try {
    handle = await open(filePath, 'r');
    const info = await handle.stat();
    if (!info.isFile()) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'Knolo MCP config path must point to a regular file.'
      );
    }
    if (info.size > maxBytes) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `Knolo MCP config exceeds the maximum size limit (${maxBytes} bytes).`
      );
    }
    const chunks: Uint8Array[] = [];
    let total = 0;
    const scratch = new Uint8Array(CONFIG_READ_CHUNK_BYTES);
    while (true) {
      const remaining = maxBytes + 1 - total;
      const toRead = Math.min(scratch.length, remaining);
      const { bytesRead } = await handle.read(scratch, 0, toRead, null);
      if (bytesRead === 0) break;
      total += bytesRead;
      if (total > maxBytes) {
        throw new KnoloPluginError(
          'IMAGE_INVALID',
          `Knolo MCP config exceeds the maximum size limit (${maxBytes} bytes).`
        );
      }
      chunks.push(scratch.slice(0, bytesRead));
    }
    const result = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      result.set(chunk, offset);
      offset += chunk.length;
    }
    return result;
  } finally {
    await handle?.close();
  }
}

export function configPathFromArgs(
  argv: readonly string[],
  env: NodeJS.ProcessEnv
): string {
  let fromFlag: string | undefined;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--config') {
      if (fromFlag !== undefined) {
        throw new KnoloPluginError(
          'QUERY_INVALID',
          '--config may only be specified once.'
        );
      }
      const value = argv[index + 1];
      if (
        typeof value !== 'string' ||
        !value ||
        value.startsWith('--') ||
        value.includes('\0')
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
  const envConfig =
    env &&
    typeof env === 'object' &&
    Object.prototype.hasOwnProperty.call(env, 'KNOLO_MCP_CONFIG')
      ? env.KNOLO_MCP_CONFIG
      : undefined;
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
    !filePath ||
    filePath.includes('\0') ||
    !path.isAbsolute(filePath)
  ) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Knolo MCP config path must be absolute.'
    );
  }
  let bytes: Uint8Array;
  try {
    bytes = await readRegularFileBounded(filePath, MAX_MCP_CONFIG_BYTES);
  } catch (error) {
    if (error instanceof KnoloPluginError) throw error;
    throw new KnoloPluginError(
      'IMAGE_UNAVAILABLE',
      `Could not read Knolo MCP config: ${
        error instanceof Error ? error.message : 'unknown error'
      }`
    );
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
  assertBoundedJsonDepth(parsed, MAX_CONFIG_JSON_DEPTH);
  return parseKnoloMcpConfig(parsed);
}
