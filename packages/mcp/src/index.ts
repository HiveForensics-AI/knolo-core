import { KnoloOpenClawService } from '@knolo/tools';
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

function hasCallerKiteMount(
  config: KnoloMcpConfig,
  agentId = config.agentId
): boolean {
  return config.mounts.some(
    (mount) => mount.kite !== undefined && mount.agents.includes(agentId)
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
  const server = new McpServer({ name: 'knolo', version: '0.2.5' });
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
  const config = await loadKnoloMcpConfigFile(configPath);
  const pluginConfig = knoloPluginConfig(config);
  const service = await KnoloOpenClawService.create(pluginConfig);
  const graphs = await pinConfiguredGraphs(config, service);
  let hasKite = hasCallerKiteMount(config, config.agentId);
  let loadedHasKite: boolean | undefined;
  let loadGeneration = 0;
  let refreshTail: Promise<void> = Promise.resolve();
  const rawRefresh = await createImageRefresh({
    configPath,
    agentId: config.agentId,
    loadConfig: async () => {
      const loaded = await loadKnoloMcpConfigFile(configPath);
      loadedHasKite = hasCallerKiteMount(loaded, config.agentId);
      loadGeneration += 1;
      return loaded;
    },
    service,
    graphs,
    pluginConfig,
    graphPaths: config.mounts.flatMap((mount) =>
      mount.kar && mount.agents.includes(config.agentId)
        ? [mount.kar.graphPath]
        : []
    ),
  });
  const refresh: ImageRefresh = () => {
    const run = refreshTail.then(async () => {
      const before = loadGeneration;
      await rawRefresh();
      if (loadGeneration !== before && loadedHasKite !== undefined) {
        hasKite = loadedHasKite;
      }
    });
    refreshTail = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  };
  const rebuild = createRebuildRunner();
  const beforeRead = async (): Promise<void> => {
    try {
      const current = await loadKnoloMcpConfigFile(configPath);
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
      hasKite,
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
