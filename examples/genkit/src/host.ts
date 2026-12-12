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

const DRAFT_2020_12_SCHEMA = 'https://json-schema.org/draft/2020-12/schema';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');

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
    const rawArgs = env.KNOLO_MCP_ARGS;
    if (rawArgs === undefined) {
      return { command: envCommand, argsPrefix: [] };
    }
    const parsed: unknown = JSON.parse(rawArgs);
    if (
      !Array.isArray(parsed) ||
      !parsed.every((item): item is string => typeof item === 'string')
    ) {
      throw new Error('KNOLO_MCP_ARGS must be a JSON array of strings.');
    }
    return { command: envCommand, argsPrefix: parsed };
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

  return {
    command: process.platform === 'win32' ? 'npx.cmd' : 'npx',
    argsPrefix: ['-y', PUBLISHED_MCP_PACKAGE],
  };
}

export function createKnoloMcpHost(
  options: KnoloMcpHostOptions = {}
): GenkitMcpHost {
  const configPath = options.configPath ?? resolveMcpConfigPath();
  if (!configPath) {
    throw new Error('Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path.');
  }
  if (!path.isAbsolute(configPath)) {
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
        args: [...argsPrefix, '--config', configPath],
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
export function normalizeDraft2020SchemaInPlace(schema: unknown): void {
  if (schema === null || typeof schema !== 'object') return;
  if (Array.isArray(schema)) {
    for (const item of schema) normalizeDraft2020SchemaInPlace(item);
    return;
  }
  const record = schema as Record<string, unknown>;
  if (record.$schema === DRAFT_2020_12_SCHEMA) {
    delete record.$schema;
  }
  for (const value of Object.values(record)) {
    normalizeDraft2020SchemaInPlace(value);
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
