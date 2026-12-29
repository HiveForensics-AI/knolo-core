import { access, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [input, output, ...extra] = process.argv.slice(2);
if (!input || !output || extra.length) {
  throw new Error(
    'Usage: node config.mjs <knolo-mcp.json> <new-inspector.json>'
  );
}

const server = fileURLToPath(
  new URL('../../packages/mcp/bin/knolo-mcp.mjs', import.meta.url)
);
const config = path.resolve(input);
await access(server);
await access(config);

// Inspector starts the server from its own working directory. Keep paths
// absolute and arguments separate, including on Windows.
const catalog = {
  mcpServers: {
    knolo: {
      command: process.execPath,
      args: [server, '--config', config],
    },
  },
};
await writeFile(output, `${JSON.stringify(catalog, null, 2)}\n`, {
  flag: 'wx',
});
