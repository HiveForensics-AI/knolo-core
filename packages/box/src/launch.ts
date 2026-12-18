import { spawn } from 'node:child_process';
import { statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BoxError } from './errors.js';

export function mcpBinPath(
  start = path.dirname(fileURLToPath(import.meta.url))
): string {
  let dir = path.resolve(start);
  for (;;) {
    const candidate = path.join(
      dir,
      'node_modules',
      '@knolo',
      'mcp',
      'bin',
      'knolo-mcp.mjs'
    );
    try {
      if (statSync(candidate).isFile()) return candidate;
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
    }
  );
  return new Promise((resolve, reject) => {
    // MCP hosts stop the launcher by PID, rather than signalling its whole
    // process group. Keep the inherited stdio server from outliving it.
    const interrupt = (): void => {
      child.kill('SIGINT');
    };
    const terminate = (): void => {
      child.kill('SIGTERM');
    };
    const cleanup = (): void => {
      process.off('SIGINT', interrupt);
      process.off('SIGTERM', terminate);
    };
    process.on('SIGINT', interrupt);
    process.on('SIGTERM', terminate);
    child.once('error', (error) => {
      cleanup();
      reject(error);
    });
    child.once('exit', (code) => {
      cleanup();
      resolve(code ?? 1);
    });
  });
}
