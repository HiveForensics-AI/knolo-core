// SPDX-License-Identifier: Apache-2.0
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function configFor(
  config,
  server = process.env.MCP_BIN ||
    resolve(import.meta.dirname, '../../packages/mcp/bin/knolo-mcp.mjs')
) {
  return {
    mcpServers: {
      Knolo: {
        command: process.execPath,
        args: [realpathSync(server), '--config', realpathSync(config)],
      },
    },
  };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  if (!process.argv[2])
    throw Error('Usage: node config.mjs /path/to/knolo-mcp-shared.json');
  console.log(JSON.stringify(configFor(process.argv[2]), null, 2));
}
