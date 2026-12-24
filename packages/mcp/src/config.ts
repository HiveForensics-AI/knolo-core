import { readFile, stat } from 'node:fs/promises';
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

const nonBlankText = (label: string, maxLen?: number) => {
  const base =
    maxLen !== undefined ? z.string().min(1).max(maxLen) : z.string().min(1);
  return base.refine(
    (value) => value.trim().length > 0 && !value.includes('\0'),
    {
      message: `${label} must be a non-empty string without NUL bytes.`,
    }
  );
};

const pathStringSchema = (label: string) =>
  z
    .string()
    .min(1)
    .refine((value) => value.trim().length > 0 && !value.includes('\0'), {
      message: `${label} must be a non-empty path without NUL bytes.`,
    });

const karMountSchema = z
  .object({
    graphPath: pathStringSchema('graphPath'),
    graphSha256: z.string().regex(SHA256_PATTERN),
  })
  .strict();

const mountSchema = z
  .object({
    id: identifierSchema,
    path: pathStringSchema('mount path'),
    sha256: z.string().regex(SHA256_PATTERN),
    stateRoot: z.string().regex(ROOT_PATTERN),
    policyPath: pathStringSchema('policyPath'),
    agents: z.array(identifierSchema).min(1),
    principal: nonBlankText('principal'),
    kar: karMountSchema.optional(),
    kite: z.object({}).strict().optional(),
    builtAt: nonBlankText('builtAt').optional(),
    sourceDigest: z.string().regex(SHA256_PATTERN).optional(),
    sourceRoots: z.array(pathStringSchema('source root')).min(1).optional(),
  })
  .strict();

export const knoloMcpConfigSchema = z
  .object({
    agentId: identifierSchema.default('mcp'),
    sessionId: nonBlankText('sessionId', 256).optional(),
    autoRebuild: z
      .object({
        command: nonBlankText('autoRebuild.command'),
        args: z
          .array(
            z.string().refine((value) => !value.includes('\0'), {
              message: 'autoRebuild.args entries must not contain NUL bytes.',
            })
          )
          .min(1),
        timeoutMs: z
          .number()
          .int()
          .min(1)
          .max(MAX_REBUILD_TIMEOUT_MS)
          .optional(),
      })
      .strict()
      .optional(),
    grokHome: pathStringSchema('grokHome').optional(),
    auditDir: pathStringSchema('auditDir'),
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
    if (!path.isAbsolute(config.auditDir)) {
      context.addIssue({
        code: 'custom',
        path: ['auditDir'],
        message: 'auditDir must be an absolute path.',
      });
    }
    if (config.grokHome && !path.isAbsolute(config.grokHome)) {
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
      if (!path.isAbsolute(mount.path)) {
        context.addIssue({
          code: 'custom',
          path: ['mounts', index, 'path'],
          message: 'mount path must be an absolute path.',
        });
      }
      if (!path.isAbsolute(mount.policyPath)) {
        context.addIssue({
          code: 'custom',
          path: ['mounts', index, 'policyPath'],
          message: 'policyPath must be an absolute path.',
        });
      }
      if (mount.kar && !path.isAbsolute(mount.kar.graphPath)) {
        context.addIssue({
          code: 'custom',
          path: ['mounts', index, 'kar', 'graphPath'],
          message: 'graphPath must be an absolute path.',
        });
      }
      mount.sourceRoots?.forEach((root, rootIndex) => {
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
const FATAL_UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });

export function configPathFromArgs(
  argv: readonly string[],
  env: NodeJS.ProcessEnv
): string {
  let argLen: number;
  try {
    if (!Array.isArray(argv)) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        'Arguments must be an array of strings.'
      );
    }
    argLen = argv.length;
  } catch (error) {
    if (error instanceof KnoloPluginError) throw error;
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Arguments must be an array of strings.'
    );
  }
  if (
    typeof argLen !== 'number' ||
    !Number.isSafeInteger(argLen) ||
    argLen < 0 ||
    Object.is(argLen, -0)
  ) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Arguments must be an array of strings.'
    );
  }
  let fromFlag: string | undefined;
  for (let index = 0; index < argLen; index += 1) {
    let arg: unknown;
    try {
      if (
        argv.length !== argLen ||
        !Object.prototype.hasOwnProperty.call(argv, index)
      ) {
        throw new KnoloPluginError(
          'QUERY_INVALID',
          'Arguments must be a dense array of strings.'
        );
      }
      arg = argv[index];
    } catch (error) {
      if (error instanceof KnoloPluginError) throw error;
      throw new KnoloPluginError(
        'QUERY_INVALID',
        'Arguments must be an array of strings.'
      );
    }
    if (typeof arg !== 'string') {
      throw new KnoloPluginError('QUERY_INVALID', 'Arguments must be strings.');
    }
    if (arg === '--config') {
      if (fromFlag !== undefined) {
        throw new KnoloPluginError(
          'QUERY_INVALID',
          '--config may only be specified once.'
        );
      }
      let value: unknown;
      try {
        if (
          index + 1 >= argLen ||
          !Object.prototype.hasOwnProperty.call(argv, index + 1)
        ) {
          throw new KnoloPluginError(
            'QUERY_INVALID',
            '--config requires an absolute path.'
          );
        }
        value = argv[index + 1];
      } catch (error) {
        if (error instanceof KnoloPluginError) throw error;
        throw new KnoloPluginError(
          'QUERY_INVALID',
          '--config requires an absolute path.'
        );
      }
      if (
        typeof value !== 'string' ||
        !value.trim() ||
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
  let envConfig: unknown;
  try {
    envConfig =
      env &&
      typeof env === 'object' &&
      Object.prototype.hasOwnProperty.call(env, 'KNOLO_MCP_CONFIG')
        ? env.KNOLO_MCP_CONFIG
        : undefined;
  } catch {
    envConfig = undefined;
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
  try {
    const info = await stat(filePath);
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
    bytes = new Uint8Array(await readFile(filePath));
    if (bytes.byteLength > MAX_MCP_CONFIG_BYTES) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `Knolo MCP config exceeds the maximum size limit (${MAX_MCP_CONFIG_BYTES} bytes).`
      );
    }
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
  return parseKnoloMcpConfig(parsed);
}
