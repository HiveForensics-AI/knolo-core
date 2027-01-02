// Activepieces MCP action descriptor for querying a pinned local Knolo Knowledge Image.
// Keeps automation steps read-only, deterministic, and fail-closed on missing configs.

import path from 'node:path';

export interface ActivepiecesKnoloMcpSpec {
  pieceName: string;
  actionName: string;
  transport: 'stdio';
  command: string;
  args: readonly string[];
  allowedTools: readonly string[];
}

export function createActivepiecesKnoloSpec(
  knoloConfigPath: string
): ActivepiecesKnoloMcpSpec {
  if (
    typeof knoloConfigPath !== 'string' ||
    !path.posix.isAbsolute(knoloConfigPath)
  ) {
    throw new Error(
      'knoloConfigPath must be an absolute POSIX path so @knolo/mcp fails closed'
    );
  }
  return {
    pieceName: 'piece-knolo-mcp',
    actionName: 'search_pinned_image',
    transport: 'stdio',
    command: 'npx',
    args: Object.freeze([
      '-y',
      '@knolo/mcp@0.2.6',
      '--config',
      knoloConfigPath,
    ]),
    allowedTools: Object.freeze([
      'knolo_get',
      'knolo_search',
      'knolo_status',
      'knolo_verify',
    ]),
  };
}
