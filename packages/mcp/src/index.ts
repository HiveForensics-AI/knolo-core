import path from 'node:path';
import { KnoloOpenClawService, KnoloPluginError } from '@knolo/tools';
import { McpServer } from '@modelcontextprotocol/server';
import {
  knoloPluginConfig,
  loadKnoloMcpConfigFile,
  type KnoloMcpConfig,
  parseKnoloMcpConfig,
} from './config.js';
import { pinConfiguredGraphs, type PinnedKarGraph } from './graphs.js';
import { createRebuildRunner } from './rebuild-runner.js';
import { createImageRefresh, type ImageRefresh } from './refresh.js';
import { registerKnoloTools } from './tools.js';

function hasLoneSurrogate(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < value.length ? value.charCodeAt(i + 1) : 0;
      if (next < 0xdc00 || next > 0xdfff) return true;
      i += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

function hasCallerKiteMount(config: KnoloMcpConfig): boolean {
  return config.mounts.some(
    (mount) =>
      Object.prototype.hasOwnProperty.call(mount, 'kite') &&
      mount.kite !== undefined &&
      mount.agents.includes(config.agentId)
  );
}

export function createKnoloMcpServer(options: {
  service: KnoloOpenClawService;
  agentId: string;
  sessionId?: string;
  maxHits: number;
  graphs: ReadonlyMap<string, PinnedKarGraph>;
  hasKite?: boolean;
  refresh?: ImageRefresh;
  beforeRead?: () => Promise<void>;
}): McpServer {
  const server = new McpServer({ name: 'knolo', version: '0.2.7' });
  registerKnoloTools(server, options);
  return server;
}

export async function createKnoloMcp(input: unknown): Promise<{
  config: KnoloMcpConfig;
  service: KnoloOpenClawService;
  graphs: Map<string, PinnedKarGraph>;
  server: McpServer;
}> {
  const config = parseKnoloMcpConfig(input);
  const service = await KnoloOpenClawService.create(knoloPluginConfig(config));
  const graphs = await pinConfiguredGraphs(config, service);
  return {
    config,
    service,
    graphs,
    server: createKnoloMcpServer({
      service,
      agentId: config.agentId,
      ...(config.sessionId === undefined
        ? {}
        : { sessionId: config.sessionId }),
      maxHits: config.maxHits,
      graphs,
      hasKite: hasCallerKiteMount(config),
    }),
  };
}

export async function openKnoloMcp(configPath: string): Promise<{
  config: KnoloMcpConfig;
  service: KnoloOpenClawService;
  graphs: Map<string, PinnedKarGraph>;
  refresh: ImageRefresh;
  createServer: () => McpServer;
  server: McpServer;
}> {
  if (
    typeof configPath !== 'string' ||
    configPath.trim().length === 0 ||
    configPath.includes('\0') ||
    hasLoneSurrogate(configPath)
  ) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Knolo MCP config path must be a non-empty valid absolute path.'
    );
  }
  if (!path.isAbsolute(configPath)) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Knolo MCP config path must be absolute.'
    );
  }
  const resolvedConfigPath = path.resolve(configPath);
  const config = await loadKnoloMcpConfigFile(resolvedConfigPath);
  const pluginConfig = knoloPluginConfig(config);
  const service = await KnoloOpenClawService.create(pluginConfig);
  const graphs = await pinConfiguredGraphs(config, service);
  const refresh = await createImageRefresh({
    configPath: resolvedConfigPath,
    agentId: config.agentId,
    loadConfig: () => loadKnoloMcpConfigFile(resolvedConfigPath),
    service,
    graphs,
    pluginConfig,
    graphPaths: config.mounts.flatMap((mount) =>
      mount.kar && mount.agents.includes(config.agentId)
        ? [mount.kar.graphPath]
        : []
    ),
  });
  const rebuild = createRebuildRunner();
  const beforeRead = async (): Promise<void> => {
    try {
      const current = await loadKnoloMcpConfigFile(resolvedConfigPath);
      if (current.autoRebuild) {
        await rebuild(current.autoRebuild);
      }
    } catch {
      // A hook that cannot be read leaves the loaded image in place.
    }
    await refresh();
  };
  const createServer = (): McpServer =>
    createKnoloMcpServer({
      service,
      agentId: config.agentId,
      ...(config.sessionId === undefined
        ? {}
        : { sessionId: config.sessionId }),
      maxHits: config.maxHits,
      graphs,
      hasKite: hasCallerKiteMount(config),
      refresh,
      beforeRead,
    });
  let defaultServer: McpServer | undefined;
  return {
    config,
    service,
    graphs,
    refresh,
    createServer,
    get server(): McpServer {
      defaultServer ??= createServer();
      return defaultServer;
    },
  };
}

export {
  configPathFromArgs,
  loadKnoloMcpConfigFile,
  parseKnoloMcpConfig,
} from './config.js';
export type { KnoloMcpConfig } from './config.js';
