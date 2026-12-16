import { spawn } from 'node:child_process';
import { statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BoxError } from './errors.js';

function validateStartDir(start: unknown): string {
  if (typeof start !== 'string' || !start.trim() || start.includes('\0')) {
    throw new BoxError(
      'BOX_CONFIG',
      'Start directory must be a non-empty path without NUL bytes.'
    );
  }
  return path.resolve(start);
}

function validateConfigPath(configPath: unknown): string {
  if (
    typeof configPath !== 'string' ||
    !configPath.trim() ||
    configPath.includes('\0') ||
    !path.isAbsolute(configPath)
  ) {
    throw new BoxError(
      'BOX_CONFIG',
      'MCP config path must be an absolute path without NUL bytes.'
    );
  }
  return configPath;
}

export function mcpBinPath(
  start = path.dirname(fileURLToPath(import.meta.url))
): string {
  let dir = validateStartDir(start);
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

export async function launchMcp(configPath: string): Promise<number> {
  const validatedConfigPath = validateConfigPath(configPath);
  const child = spawn(
    process.execPath,
    [mcpBinPath(), '--config', validatedConfigPath],
    {
      stdio: 'inherit',
    }
  );
  return new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code) => resolve(code ?? 1));
  });
}
