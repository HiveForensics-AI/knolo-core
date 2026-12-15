import { readFile } from 'node:fs/promises';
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
// A namespace import, so an older @knolo/tools without the export still links
// and the check below can say what it needs.
import * as knoloTools from '@knolo/tools';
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
    textMatcher: z.enum(['legacy-v1', 'unicode-nfkc-v2']).optional(),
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
  // zod reads each known key with an ordinary read, so it would also read an
  // inherited key (an optional grokHome, autoRebuild or textMatcher on a
  // polluted Object.prototype) or call an accessor. zod therefore validates a
  // copy that holds only the input's own data properties, in null-prototype
  // records (an accessor is rejected before zod runs), and its output is
  // copied the same way, so the code that uses the config never reads an
  // optional key that the file does not set.
  input = ownConfigDataV1(input);
  const ownsTextMatcher =
    input !== null &&
    typeof input === 'object' &&
    ownConfigField(input, 'textMatcher') !== undefined;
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
  if (!ownsTextMatcher) delete parsed.data.textMatcher;
  assertTextMatcherSupported(
    ownConfigField(parsed.data, 'textMatcher') as KnoloMcpConfig['textMatcher']
  );
  return ownConfigDataV1(parsed.data) as KnoloMcpConfig;
}

// A copy of a configuration value that holds only its own data: records
// become null-prototype records of their own enumerable string keys, arrays
// new arrays of their own indices, both written with Object.defineProperty.
// Each property is read once, through its own descriptor; an accessor is
// rejected without being called. So a key that the input does not own (for
// example an optional key on a polluted Object.prototype, such as grokHome or
// autoRebuild) is never seen by the validation or by the code that uses the
// copy, and no inherited setter runs. Built-ins captured when the module
// loads.
const configOwnKeysV1 = Reflect.ownKeys;
const configDescriptorV1 = Reflect.getOwnPropertyDescriptor;
const configDefineV1 = Object.defineProperty;
const configCreateV1 = Object.create;
const configIsArrayV1 = Array.isArray;
const configHasOwnV1 = Function.prototype.call.bind(
  Object.prototype.hasOwnProperty
) as (value: object, key: PropertyKey) => boolean;
const CONFIG_MAX_DEPTH_V1 = 64;

function failConfigV1(message: string, _topKey: string): never {
  throw new KnoloPluginError('IMAGE_INVALID', 'Knolo MCP config ' + message);
}

function defineConfigFieldV1(
  target: object,
  key: string,
  value: unknown
): void {
  const descriptor = configCreateV1(null) as PropertyDescriptor;
  descriptor.value = value;
  descriptor.writable = true;
  descriptor.enumerable = true;
  descriptor.configurable = true;
  configDefineV1(target, key, descriptor);
}

function configFieldPathV1(at: string, key: string): string {
  return at ? at + '.' + key : key;
}

function configDataFieldV1(source: object, key: string, at: string): unknown {
  const descriptor = configDescriptorV1(source, key);
  if (descriptor === undefined) return undefined;
  if (!configHasOwnV1(descriptor, 'value'))
    failConfigV1(
      configFieldPathV1(at, key) + ' must be a data property, not an accessor.',
      at === '' ? key : ''
    );
  return descriptor.value;
}

function ownConfigDataV1(value: unknown, at = '', depth = 0): unknown {
  if (value === null || typeof value !== 'object') return value;
  if (depth >= CONFIG_MAX_DEPTH_V1)
    failConfigV1((at || 'config') + ' is nested too deeply.', '');
  if (configIsArrayV1(value)) {
    const length = configDataFieldV1(value, 'length', at) as number;
    const copy: unknown[] = [];
    for (let index = 0; index < length; index++) {
      const key = String(index);
      defineConfigFieldV1(
        copy,
        key,
        ownConfigDataV1(
          configDataFieldV1(value, key, at),
          configFieldPathV1(at, key),
          depth + 1
        )
      );
    }
    return copy;
  }
  const copy = configCreateV1(null) as Record<string, unknown>;
  const keys = configOwnKeysV1(value);
  for (let index = 0; index < keys.length; index++) {
    const key = keys[index];
    if (typeof key !== 'string') continue;
    const descriptor = configDescriptorV1(value, key);
    if (descriptor === undefined || descriptor.enumerable !== true) continue;
    if (!configHasOwnV1(descriptor, 'value'))
      failConfigV1(
        configFieldPathV1(at, key) +
          ' must be a data property, not an accessor.',
        at === '' ? key : ''
      );
    defineConfigFieldV1(
      copy,
      key,
      ownConfigDataV1(descriptor.value, configFieldPathV1(at, key), depth + 1)
    );
  }
  return copy;
}

// Captured when the module loads.
const reflectGetOwnPropertyDescriptorV1 = Reflect.getOwnPropertyDescriptor;
const hasOwnPropertyV1 = Function.prototype.call.bind(
  Object.prototype.hasOwnProperty
) as (value: object, key: PropertyKey) => boolean;

// An optional config field that knoloPluginConfig copies only when it is set,
// read once from its own descriptor: undefined when it is missing (an
// inherited value from a polluted Object.prototype is not a setting); an
// accessor is rejected without being called.
function ownConfigField(
  config: object,
  key: 'textMatcher' | 'grokHome'
): unknown {
  const descriptor = reflectGetOwnPropertyDescriptorV1(config, key);
  if (descriptor === undefined) return undefined;
  if (!hasOwnPropertyV1(descriptor, 'value'))
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `Knolo MCP config ${key} must be a data property, not an accessor.`
    );
  return descriptor.value;
}

export const KNOLO_MCP_TEXT_MATCHER_REQUIREMENT =
  "knolo-mcp.json textMatcher 'unicode-nfkc-v2' needs @knolo/tools newer than 0.2.3 (a release that exports KNOLO_CORE_SUPPORTS_UNICODE_NFKC_V2) on an @knolo/core newer than 6.2.5. An older @knolo/tools ignores textMatcher and would search with legacy-v1, so knolo-mcp does not start.";

/**
 * Refuses unicode-nfkc-v2 unless the installed @knolo/tools reports that it
 * runs it. @knolo/tools 0.2.3 and older do not know textMatcher and would
 * silently search with legacy-v1.
 */
export function assertTextMatcherSupported(
  textMatcher: KnoloMcpConfig['textMatcher'],
  tools: Record<string, unknown> = knoloTools as unknown as Record<
    string,
    unknown
  >
): void {
  if (
    textMatcher === 'unicode-nfkc-v2' &&
    tools.KNOLO_CORE_SUPPORTS_UNICODE_NFKC_V2 !== true
  )
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      KNOLO_MCP_TEXT_MATCHER_REQUIREMENT
    );
}

export function knoloPluginConfig(config: KnoloMcpConfig): KnoloPluginConfig {
  // Read once each, from own descriptors: the matcher that is checked is the
  // matcher that is returned, and an inherited textMatcher or grokHome is not
  // copied.
  const textMatcher = ownConfigField(
    config,
    'textMatcher'
  ) as KnoloMcpConfig['textMatcher'];
  const grokHome = ownConfigField(config, 'grokHome') as
    KnoloMcpConfig['grokHome'] | undefined;
  assertTextMatcherSupported(textMatcher);
  // A null-prototype copy of own data only, so a caller that reads an
  // optional field the config does not set (grokHome on reload) never gets
  // a value from a polluted Object.prototype.
  return ownConfigDataV1({
    ...(grokHome ? { grokHome } : {}),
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
    ...(textMatcher ? { textMatcher } : {}),
  }) as KnoloPluginConfig;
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
      if (!value || value.startsWith('--')) {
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
  const selected = fromFlag ?? env.KNOLO_MCP_CONFIG;
  if (typeof selected !== 'string' || !selected) {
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
  if (!path.isAbsolute(filePath)) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Knolo MCP config path must be absolute.'
    );
  }
  let text: string;
  try {
    text = await readFile(filePath, 'utf8');
  } catch (error) {
    throw new KnoloPluginError(
      'IMAGE_UNAVAILABLE',
      `Could not read Knolo MCP config: ${
        error instanceof Error ? error.message : 'unknown error'
      }`
    );
  }
  let parsed: unknown;
  try {
    // Windows editors and PowerShell save UTF-8 with a byte order mark, which
    // readFile keeps and JSON.parse rejects.
    parsed = JSON.parse(text.replace(/^﻿/, ''));
  } catch {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'Knolo MCP config is not valid JSON.'
    );
  }
  return parseKnoloMcpConfig(parsed);
}
