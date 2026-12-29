// Produce a server-side llama.cpp config. Avoid npx, a shell and relative paths.
import { accessSync, statSync, writeFileSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';

const [mount, output, ...extra] = process.argv.slice(2);
if (!mount || !isAbsolute(mount) || !output || extra.length) {
  throw new Error(
    'Usage: node configure.mjs <absolute knolo-mcp.json> <new llama-mcp.json>'
  );
}
if (!statSync(mount).isFile()) throw new Error('Expected a Knolo config file');

const bin = fileURLToPath(
  new URL('../../packages/mcp/bin/knolo-mcp.mjs', import.meta.url)
);
accessSync(bin);
const config = {
  mcpServers: {
    shelf: {
      command: process.execPath,
      args: [bin, '--config', mount],
      timeout_ms: 30000,
    },
  },
};

writeFileSync(output, JSON.stringify(config, null, 2) + '\n', {
  flag: 'wx',
  mode: 0o600,
});
