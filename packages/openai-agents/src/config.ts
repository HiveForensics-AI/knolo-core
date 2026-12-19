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

const ID_PATTERN = /^[a-zA-Z0-9_.-]+$/;
const SHA256_PATTERN = /^[a-f0-9]{64}$/;
const ROOT_PATTERN = /^sha256-[a-f0-9]{64}$/;
const UTF8 = new TextDecoder('utf-8', { fatal: true });
const MAX_CONFIG_BYTES = 1024 * 1024;
const isSafeAbs = (value: string) =>
  !value.includes('\0') && path.isAbsolute(value);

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
    if (!isSafeAbs(config.auditDir)) {
      context.addIssue({
        code: 'custom',
        path: ['auditDir'],
        message: 'auditDir must be an absolute path.',
      });
    }
    if (config.grokHome && !isSafeAbs(config.grokHome)) {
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
          message: `Duplicate mount id: ${mount.id}.`,
        });
      } else {
        seenMountIds.add(mount.id);
      }
      if (!isSafeAbs(mount.path)) {
        context.addIssue({
          code: 'custom',
          path: ['mounts', index, 'path'],
          message: 'mount path must be an absolute path.',
        });
      }
      if (!isSafeAbs(mount.policyPath)) {
        context.addIssue({
          code: 'custom',
          path: ['mounts', index, 'policyPath'],
          message: 'policyPath must be an absolute path.',
        });
      }
      if (mount.kar && !isSafeAbs(mount.kar.graphPath)) {
        context.addIssue({
          code: 'custom',
          path: ['mounts', index, 'kar', 'graphPath'],
          message: 'graphPath must be an absolute path.',
        });
      }
      mount.sourceRoots?.forEach((root, rootIndex) => {
        if (!isSafeAbs(root)) {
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

export function parseKnoloOpenAIAgentsConfig(
  input: unknown
): KnoloOpenAIAgentsConfig {
  const parsed = knoloOpenAIAgentsConfigSchema.safeParse(input);
  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((issue) => {
        const place = issue.path.length ? issue.path.join('.') : 'config';
        return `${place}: ${issue.message}`;
      })
      .join('; ');
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `Knolo config is invalid: ${detail}`
    );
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

export async function loadKnoloOpenAIAgentsConfigFile(
  filePath: string
): Promise<KnoloOpenAIAgentsConfig> {
  if (typeof filePath !== 'string' || !isSafeAbs(filePath)) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Knolo config path must be absolute.'
    );
  }
  let raw: Buffer;
  try {
    const handle = await open(filePath, 'r');
    try {
      const info = await handle.stat({ bigint: true });
      if (!info.isFile())
        throw new KnoloPluginError(
          'IMAGE_UNAVAILABLE',
          'Knolo config path must be a regular file.'
        );
      if (info.size > BigInt(MAX_CONFIG_BYTES))
        throw new KnoloPluginError('IMAGE_INVALID', 'Knolo config too large.');
      raw = await handle.readFile();
    } finally {
      await handle.close();
    }
  } catch (error) {
    if (error instanceof KnoloPluginError) throw error;
    throw new KnoloPluginError(
      'IMAGE_UNAVAILABLE',
      `Could not read Knolo config: ${
        error instanceof Error ? error.message : 'unknown error'
      }`
    );
  }
  if (raw.byteLength > MAX_CONFIG_BYTES)
    throw new KnoloPluginError('IMAGE_INVALID', 'Knolo config too large.');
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
