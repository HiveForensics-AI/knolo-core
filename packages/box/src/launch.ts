import { spawn } from 'node:child_process';
import { realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BoxError } from './errors.js';

const MAX_ASCENT_HOPS = 64;

export function mcpBinPath(
  start = path.dirname(fileURLToPath(import.meta.url))
): string {
  let dir = path.resolve(start);
  for (let hop = 0; hop < MAX_ASCENT_HOPS; hop += 1) {
    const candidate = path.join(
      dir,
      'node_modules',
      '@knolo',
      'mcp',
      'bin',
      'knolo-mcp.mjs'
    );
    try {
      const real = realpathSync(candidate);
      if (statSync(real).isFile()) return real;
    } catch {
      // Try parent directory.
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  throw new BoxError('BOX_MCP_MISSING', 'knolo-mcp is not installed.');
}

export function launchMcp(configPath: string): Promise<number> {
  const child = spawn(
    process.execPath,
    [mcpBinPath(), '--config', configPath],
    {
      stdio: 'inherit',
      shell: false,
    }
  );
  return new Promise((resolve, reject) => {
    const onError = (error: Error) => {
      child.off('exit', onExit);
      reject(error);
    };
    const onExit = (code: number | null) => {
      child.off('error', onError);
      resolve(code ?? 1);
    };
    child.once('error', onError);
    child.once('exit', onExit);
  });
}
