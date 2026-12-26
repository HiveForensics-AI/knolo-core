// Cloudflare Agents SDK local dev / sidecar MCP bridge config helper for Knolo.
// Validates a pinned Knolo MCP stdio manifest and builds the local tool proxy
// descriptor that a Cloudflare Agent Worker or local wrangler dev session can
// consume without exposing private files or unpinned knowledge images.

export interface KnoloMcpServerSpec {
  command: string;
  args: string[];
  env?: Record<string, string>;
}

export interface CloudflareAgentKnoloConfig {
  agentBinding: string;
  serverName: string;
  transport: 'stdio-sidecar';
  knoloConfigPath: string;
  allowedTools: readonly string[];
  server: KnoloMcpServerSpec;
}

export const READ_ONLY_KNOLO_TOOLS = Object.freeze([
  'knolo_get',
  'knolo_search',
  'knolo_status',
  'knolo_verify',
] as const);

export function createCloudflareKnoloBridgeConfig(
  knoloConfigPath: string,
  agentBinding = 'KNOLO_AGENT'
): CloudflareAgentKnoloConfig {
  if (typeof knoloConfigPath !== 'string' || !knoloConfigPath.startsWith('/')) {
    throw new Error(
      'knoloConfigPath must be an absolute POSIX path so @knolo/mcp fails closed'
    );
  }
  return {
    agentBinding,
    serverName: 'knolo',
    transport: 'stdio-sidecar',
    knoloConfigPath,
    allowedTools: READ_ONLY_KNOLO_TOOLS,
    server: {
      command: 'npx',
      args: ['-y', '@knolo/mcp@0.2.6', '--config', knoloConfigPath],
    },
  };
}
