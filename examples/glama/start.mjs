import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');

export function defaultAuditDir() {
  return path.join(os.tmpdir(), 'knolo-audit');
}

export function buildGlamaConfig({ here: baseDir, auditDir, pins }) {
  if (
    pins === null ||
    typeof pins !== 'object' ||
    Array.isArray(pins) ||
    !Object.hasOwn(pins, 'sha256') ||
    !Object.hasOwn(pins, 'stateRoot') ||
    typeof pins.sha256 !== 'string' ||
    !pins.sha256.trim() ||
    typeof pins.stateRoot !== 'string' ||
    !pins.stateRoot.trim()
  ) {
    throw new Error(
      'Invalid examples/glama/pins.json: non-empty sha256 and stateRoot are required.'
    );
  }
  return {
    agentId: 'mcp',
    auditDir,
    mounts: [
      {
        id: 'glama-demo',
        path: path.join(baseDir, 'demo.v5'),
        sha256: pins.sha256.trim(),
        stateRoot: pins.stateRoot.trim(),
        policyPath: path.join(baseDir, 'policy.json'),
        agents: ['mcp'],
        principal: 'mcp:reader',
      },
    ],
  };
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const args = process.argv.slice(2);
  if (args.length === 1 && (args[0] === '--help' || args[0] === '-h')) {
    process.stdout.write('Usage: node examples/glama/start.mjs\n');
    process.exit(0);
  }
  if (args.length > 0) {
    throw new Error('Usage: node examples/glama/start.mjs');
  }
  const pins = JSON.parse(await readFile(path.join(here, 'pins.json'), 'utf8'));
  const auditDir = defaultAuditDir();
  await mkdir(auditDir, { recursive: true });
  const configPath = path.join(auditDir, 'knolo-mcp.json');
  const config = buildGlamaConfig({ here, auditDir, pins });
  await writeFile(configPath, `${JSON.stringify(config)}\n`);
  const bin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
  const child = spawn(process.execPath, [bin, '--config', configPath], {
    cwd: repoRoot,
    stdio: 'inherit',
  });
  child.on('error', (error) => {
    console.error(`Failed to launch knolo-mcp: ${error.message}`);
    process.exit(1);
  });
  child.on('exit', (code, signal) => {
    if (signal) {
      process.kill(process.pid, signal);
      return;
    }
    process.exit(code ?? 1);
  });
}
