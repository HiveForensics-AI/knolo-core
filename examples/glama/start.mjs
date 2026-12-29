import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const utf8Decoder = new TextDecoder('utf-8', { fatal: true });

const INVALID_PINS_MSG =
  'Invalid examples/glama/pins.json: non-empty sha256 and stateRoot are required.';

export function defaultAuditDir() {
  return path.join(os.tmpdir(), 'knolo-audit');
}

function readOwnStringProp(target, key) {
  let has;
  let value;
  try {
    has = Object.hasOwn(target, key);
    value = has ? target[key] : undefined;
  } catch {
    throw new Error(INVALID_PINS_MSG);
  }
  if (!has || typeof value !== 'string' || !value.trim()) {
    throw new Error(INVALID_PINS_MSG);
  }
  return value.trim();
}

export function buildGlamaConfig(options) {
  let baseDir;
  let auditDir;
  let pins;
  try {
    if (
      options === null ||
      typeof options !== 'object' ||
      Array.isArray(options)
    ) {
      throw new Error(INVALID_PINS_MSG);
    }
    Object.getPrototypeOf(options);
    baseDir = options.here;
    auditDir = options.auditDir;
    pins = options.pins;
  } catch {
    throw new Error(INVALID_PINS_MSG);
  }

  let isBadPins = false;
  try {
    if (pins === null || typeof pins !== 'object' || Array.isArray(pins)) {
      isBadPins = true;
    } else {
      Object.getPrototypeOf(pins);
    }
  } catch {
    isBadPins = true;
  }
  if (isBadPins) {
    throw new Error(INVALID_PINS_MSG);
  }

  const sha256 = readOwnStringProp(pins, 'sha256');
  const stateRoot = readOwnStringProp(pins, 'stateRoot');

  return {
    agentId: 'mcp',
    auditDir,
    mounts: [
      {
        id: 'glama-demo',
        path: path.join(baseDir, 'demo.v5'),
        sha256,
        stateRoot,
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
  const rawPinsBytes = await readFile(path.join(here, 'pins.json'));
  const pins = JSON.parse(utf8Decoder.decode(rawPinsBytes));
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
