import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMcpHost, type GenkitMcpHost } from '@genkit-ai/mcp';
import type { Genkit, ToolAction } from 'genkit';

export const PUBLISHED_MCP_PACKAGE = '@knolo/mcp@0.2.4';
export const READ_ONLY_KNOLO_TOOLS = [
  'knolo_get',
  'knolo_search',
  'knolo_status',
  'knolo_verify',
] as const;

export type ReadOnlyKnoloToolName = (typeof READ_ONLY_KNOLO_TOOLS)[number];

export interface KnoloMcpHostOptions {
  configPath?: string;
  serverName?: string;
  hostName?: string;
  command?: string;
  argsPrefix?: string[];
}

export interface DiscoveredKnoloTools {
  names: string[];
  allTools: ToolAction[];
  status: ToolAction;
  verify: ToolAction;
  search: ToolAction;
  get: ToolAction;
}

export interface ParsedToolCallResult {
  isError: boolean;
  payload: Record<string, unknown>;
  errorText: string;
}

const DRAFT_2020_12_SCHEMA_PATTERN =
  /^https?:\/\/json-schema\.org\/draft\/2020-12\/schema#?$/;

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');

export function parseJsonStringArrayEnv(
  raw: string | undefined,
  envName: string
): string[] {
  if (raw === undefined) return [];
  const trimmed = raw.trim();
  if (!trimmed) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new Error(`${envName} must be a JSON array of strings.`);
  }
  if (
    !Array.isArray(parsed) ||
    !parsed.every((item): item is string => typeof item === 'string')
  ) {
    throw new Error(`${envName} must be a JSON array of strings.`);
  }
  return parsed;
}

/**
 * Resolves a direct invocation for a published npm CLI package via `npx`.
 * On Windows, prefers `node.exe` + the sibling `npx-cli.js` entrypoint when
 * present so arguments containing spaces or shell metacharacters never pass
 * through `cmd.exe`.
 */
export function resolvePublishedNpxCommand(
  pkg: string,
  platform: NodeJS.Platform = process.platform,
  execPath: string = process.execPath
): { command: string; argsPrefix: string[] } {
  if (platform === 'win32') {
    const npxCli = path.join(
      path.dirname(execPath),
      'node_modules',
      'npm',
      'bin',
      'npx-cli.js'
    );
    if (existsSync(npxCli)) {
      return {
        command: execPath,
        argsPrefix: [npxCli, '-y', pkg],
      };
    }
    return {
      command: 'npx.cmd',
      argsPrefix: ['-y', pkg],
    };
  }
  return {
    command: 'npx',
    argsPrefix: ['-y', pkg],
  };
}

export function resolveMcpConfigPath(
  env: NodeJS.ProcessEnv = process.env
): string | undefined {
  const raw = (env.KNOLO_MCP_CONFIG ?? '').trim();
  if (!raw) return undefined;
  if (!path.isAbsolute(raw)) {
    throw new Error('KNOLO_MCP_CONFIG must be an absolute path.');
  }
  return raw;
}

export function resolveMcpServerCommand(options?: {
  command?: string;
  argsPrefix?: string[];
  env?: NodeJS.ProcessEnv;
}): { command: string; argsPrefix: string[] } {
  if (options?.command) {
    return {
      command: options.command,
      argsPrefix: options.argsPrefix ?? [],
    };
  }

  const env = options?.env ?? process.env;
  const envCommand = env.KNOLO_MCP_COMMAND?.trim();
  if (envCommand) {
    return {
      command: envCommand,
      argsPrefix: parseJsonStringArrayEnv(env.KNOLO_MCP_ARGS, 'KNOLO_MCP_ARGS'),
    };
  }

  const localBin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
  const localDist = path.join(repoRoot, 'packages/mcp/dist/index.js');
  if (
    env.KNOLO_USE_PUBLISHED !== '1' &&
    existsSync(localBin) &&
    existsSync(localDist)
  ) {
    return {
      command: process.execPath,
      argsPrefix: [localBin],
    };
  }

  return resolvePublishedNpxCommand(PUBLISHED_MCP_PACKAGE);
}

export function createKnoloMcpHost(
  options: KnoloMcpHostOptions = {}
): GenkitMcpHost {
  const rawConfigPath =
    options.configPath !== undefined
      ? options.configPath.trim()
      : resolveMcpConfigPath();
  if (!rawConfigPath) {
    throw new Error('Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path.');
  }
  if (!path.isAbsolute(rawConfigPath)) {
    throw new Error('Knolo MCP configPath must be an absolute path.');
  }

  const serverName = options.serverName ?? 'knolo';
  const hostName = options.hostName ?? 'knoloHost';
  const { command, argsPrefix } = resolveMcpServerCommand({
    ...(options.command === undefined ? {} : { command: options.command }),
    ...(options.argsPrefix === undefined
      ? {}
      : { argsPrefix: options.argsPrefix }),
  });

  return createMcpHost({
    name: hostName,
    rawToolResponses: true,
    mcpServers: {
      [serverName]: {
        command,
        args: [...argsPrefix, '--config', rawConfigPath],
      },
    },
  });
}

function bareToolName(tool: ToolAction, serverName: string): string {
  const fullName = tool.__action.name;
  const prefix = `${serverName}/`;
  return fullName.startsWith(prefix) ? fullName.slice(prefix.length) : fullName;
}

/**
 * `@knolo/mcp` (Zod v4 + MCP SDK v2) advertises JSON Schema draft 2020-12
 * `$schema` URIs on tool input schemas, whereas Genkit's default Ajv instance
 * only registers draft-07 meta-schemas. Strip only the 2020-12 `$schema`
 * declaration in place so Ajv still enforces every property/type/minLength
 * constraint without throwing a missing meta-schema error.
 */
export function normalizeDraft2020SchemaInPlace(
  schema: unknown,
  seen: WeakSet<object> = new WeakSet()
): void {
  if (schema === null || typeof schema !== 'object') return;
  if (seen.has(schema)) return;
  seen.add(schema);
  if (Array.isArray(schema)) {
    for (const item of schema) normalizeDraft2020SchemaInPlace(item, seen);
    return;
  }
  const record = schema as Record<string, unknown>;
  if (
    typeof record.$schema === 'string' &&
    DRAFT_2020_12_SCHEMA_PATTERN.test(record.$schema)
  ) {
    delete record.$schema;
  }
  for (const value of Object.values(record)) {
    normalizeDraft2020SchemaInPlace(value, seen);
  }
}

export async function discoverKnoloTools(
  ai: Genkit,
  host: GenkitMcpHost,
  serverName = 'knolo'
): Promise<DiscoveredKnoloTools> {
  await host.ready();
  const allTools = await host.getActiveTools(ai);
  const byName = new Map<string, ToolAction>();
  for (const tool of allTools) {
    normalizeDraft2020SchemaInPlace(tool.__action.inputJsonSchema);
    normalizeDraft2020SchemaInPlace(tool.__action.outputJsonSchema);
    byName.set(bareToolName(tool, serverName), tool);
  }
  const names = [...byName.keys()].sort();
  const missing = READ_ONLY_KNOLO_TOOLS.filter((name) => !byName.has(name));
  if (missing.length > 0) {
    throw new Error(
      `Knolo MCP host is missing required read-only tools: ${missing.join(', ')} (discovered: ${JSON.stringify(names)})`
    );
  }
  return {
    names,
    allTools,
    status: byName.get('knolo_status')!,
    verify: byName.get('knolo_verify')!,
    search: byName.get('knolo_search')!,
    get: byName.get('knolo_get')!,
  };
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function parseMcpToolPayload(rawResult: unknown): ParsedToolCallResult {
  if (!isPlainRecord(rawResult)) {
    return {
      isError: true,
      payload: {},
      errorText: `Unexpected MCP tool result type: ${typeof rawResult}`,
    };
  }

  const isError = Boolean(rawResult.isError || rawResult.is_error);
  const content = Array.isArray(rawResult.content) ? rawResult.content : [];
  const textParts = content
    .map((item) =>
      isPlainRecord(item) && typeof item.text === 'string' ? item.text : ''
    )
    .filter((part) => part.length > 0);
  const joinedText = textParts.join('\n').trim();

  if (isPlainRecord(rawResult.structuredContent)) {
    return {
      isError,
      payload: rawResult.structuredContent,
      errorText: isError
        ? joinedText || JSON.stringify(rawResult.structuredContent)
        : '',
    };
  }

  if (joinedText.startsWith('{')) {
    try {
      const parsed: unknown = JSON.parse(joinedText);
      if (isPlainRecord(parsed)) {
        return {
          isError,
          payload: parsed,
          errorText: isError ? joinedText : '',
        };
      }
    } catch {
      // Fall through to text wrapper.
    }
  }

  if (isError) {
    return {
      isError: true,
      payload: joinedText ? { message: joinedText } : {},
      errorText: joinedText || JSON.stringify(rawResult),
    };
  }

  return {
    isError: false,
    payload: rawResult,
    errorText: '',
  };
}
