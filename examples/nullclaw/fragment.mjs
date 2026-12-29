// SPDX-License-Identifier: Apache-2.0
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadKnoloMcpConfigFile } from '@knolo/mcp';

// Resolve against this example, never the host's working directory or PATH.
const entry = fileURLToPath(
  new URL('../bin/knolo-mcp.mjs', import.meta.resolve('@knolo/mcp'))
);

export async function fragment(configPath) {
  const config = resolve(configPath);
  const { mounts, agentId, maxImageBytes } =
    await loadKnoloMcpConfigFile(config);
  if (!mounts.some((mount) => mount.agents.includes(agentId))) {
    throw new Error('No mount allows the configured agent');
  }
  if (!(await stat(entry)).isFile()) throw new Error('Missing Knolo launcher');
  for (const mount of mounts) {
    const image = await stat(mount.path);
    if (!image.isFile() || image.size > maxImageBytes) {
      throw new Error(`Invalid image file or size for ${mount.id}`);
    }
    if (!(await stat(mount.policyPath)).isFile()) {
      throw new Error(`Expected a policy file for ${mount.id}`);
    }
    const hash = createHash('sha256');
    for await (const bytes of createReadStream(mount.path)) hash.update(bytes);
    if (hash.digest('hex') !== mount.sha256) {
      throw new Error(`Image differs from pinned bytes for ${mount.id}`);
    }
  }
  return {
    mcp_servers: {
      knolo: {
        transport: 'stdio',
        command: process.execPath,
        args: [entry, '--config', config],
        timeout_ms: 30000,
      },
    },
  };
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    if (process.argv.length !== 3) {
      throw new Error('Usage: node fragment.mjs <knolo-mcp.json>');
    }
    console.log(JSON.stringify(await fragment(process.argv[2]), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
