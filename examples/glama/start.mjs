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

function isPlainRecordSafe(value) {
  if (value === null || value === undefined || typeof value !== 'object') {
    return false;
  }
  let proto;
  try {
    if (Array.isArray(value)) return false;
    proto = Object.getPrototypeOf(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) {
    return false;
  }
  for (const probe of [
    () => Date.prototype.getTime.call(value),
    () => Map.prototype.has.call(value, undefined),
    () => Set.prototype.has.call(value, undefined),
    () => RegExp.prototype.exec.call(value, ''),
  ]) {
    try {
      probe();
      return false;
    } catch {
      // Not this exotic built-in brand.
    }
  }
  return true;
}

export function buildGlamaConfig(options) {
  if (!isPlainRecordSafe(options)) {
    throw new Error(INVALID_PINS_MSG);
  }
  let baseDir;
  let auditDir;
  let pins;
  try {
    baseDir = Object.hasOwn(options, 'here') ? options.here : undefined;
    auditDir = Object.hasOwn(options, 'auditDir')
      ? options.auditDir
      : undefined;
    pins = Object.hasOwn(options, 'pins') ? options.pins : undefined;
  } catch {
    throw new Error(INVALID_PINS_MSG);
  }
  if (!isPlainRecordSafe(pins)) {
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
