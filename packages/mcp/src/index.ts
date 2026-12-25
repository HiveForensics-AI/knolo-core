import { KnoloOpenClawService } from '@knolo/tools';
import { McpServer } from '@modelcontextprotocol/server';
import {
  createConfigLoader,
  knoloPluginConfig,
  type KnoloMcpConfig,
  parseKnoloMcpConfig,
} from './config.js';
import { pinConfiguredGraphs, type PinnedKarGraph } from './graphs.js';
import { createRebuildRunner } from './rebuild-runner.js';
import { createImageRefresh, type ImageRefresh } from './refresh.js';
import { registerKnoloTools } from './tools.js';

function hasCallerKiteMount(config: KnoloMcpConfig): boolean {
  return config.mounts.some(
    (mount) => mount.kite !== undefined && mount.agents.includes(config.agentId)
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
  const server = new McpServer({ name: 'knolo', version: '0.2.6' });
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
  const loadConfig = createConfigLoader(configPath);
  // The caller can mutate the returned config, not the loader's snapshot.
  const config = structuredClone(await loadConfig());
  const pluginConfig = knoloPluginConfig(config);
  const service = await KnoloOpenClawService.create(pluginConfig);
  const graphs = await pinConfiguredGraphs(config, service);
  const refresh = await createImageRefresh({
    configPath,
    agentId: config.agentId,
    loadConfig,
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
      const current = await loadConfig();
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
