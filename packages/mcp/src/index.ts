import { KnoloOpenClawService } from '@knolo/tools';
import {
  McpServer,
  Server,
  type JSONRPCRequest,
  type Result,
  type ServerContext,
  type Transport,
} from '@modelcontextprotocol/server';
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

const serverInfo = { name: 'knolo', version: '0.2.5' };

function hasCallerKiteMount(
  config: KnoloMcpConfig,
  agentId = config.agentId
): boolean {
  return config.mounts.some(
    (mount) => mount.kite !== undefined && mount.agents.includes(agentId)
  );
}

class FileProtocol extends Server {
  private unsubscribe?: () => void;

  constructor(
    private readonly refresh: ImageRefresh,
    private readonly subscribe: () => () => void
  ) {
    super(serverInfo, {
      debouncedNotificationMethods: ['notifications/tools/list_changed'],
    });
  }

  override async connect(transport: Transport): Promise<void> {
    this.unsubscribe = this.subscribe();
    try {
      await super.connect(transport);
    } catch (error) {
      this.unsubscribe();
      throw error;
    }
  }

  protected override _onclose(): void {
    this.unsubscribe?.();
    super._onclose();
  }

  protected override _wrapHandler(
    method: string,
    handler: (
      request: JSONRPCRequest,
      context: ServerContext
    ) => Promise<Result>
  ) {
    const dispatch = super._wrapHandler(method, handler);
    if (method !== 'tools/list') return dispatch;
    return async (...args: Parameters<typeof dispatch>) => {
      // Discovery can still list the last verified tools. Calls retry the failed refresh.
      await this.refresh().catch(() => {});
      return dispatch(...args);
    };
  }
}

class FileMcpServer extends McpServer {
  constructor(override readonly server: Server) {
    super(serverInfo);
  }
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
  const server = new McpServer(serverInfo);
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
  const { agentId, sessionId, maxHits } = config;
  let hasKite = hasCallerKiteMount(config);
  const listeners = new Set<(kite: boolean) => void>();
  const refresh = await createImageRefresh({
    configPath,
    agentId,
    loadConfig: () => loadKnoloMcpConfigFile(configPath),
    service,
    graphs,
    pluginConfig,
    graphPaths: config.mounts.flatMap((mount) =>
      mount.kar && mount.agents.includes(agentId) ? [mount.kar.graphPath] : []
    ),
    onConfigReload: (next) => {
      hasKite = hasCallerKiteMount(next, agentId);
      for (const sync of listeners) sync(hasKite);
    },
  });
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
  const createServer = (): McpServer => {
    let sync: (kite: boolean) => void = () => {};
    const protocol = new FileProtocol(refresh, () => {
      sync(hasKite);
      listeners.add(sync);
      return () => listeners.delete(sync);
    });
    const server = new FileMcpServer(protocol);
    sync = registerKnoloTools(server, {
      service,
      agentId,
      ...(sessionId === undefined ? {} : { sessionId }),
      maxHits,
      graphs,
      hasKite,
      refresh,
      beforeRead,
    });
    return server;
  };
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
