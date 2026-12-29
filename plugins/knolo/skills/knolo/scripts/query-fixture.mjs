import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { types } from 'node:util';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../../..'
);
const coreDist = path.join(repoRoot, 'packages/core/dist/index.js');
const UTF8_FATAL = new TextDecoder('utf-8', { fatal: true });
const HAS_OWN = Function.prototype.call.bind(Object.prototype.hasOwnProperty);
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const WEAKREF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const FINALIZATION_SENTINEL = {};

function hasExoticBuiltinBrand(value) {
  if (types.isNativeError(value) || types.isPromise(value)) {
    return true;
  }
  if (WEAKREF_DEREF) {
    try {
      REFLECT_APPLY(WEAKREF_DEREF, value, []);
      return true;
    } catch {
      // Not a WeakRef.
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [
        FINALIZATION_SENTINEL,
      ]);
      return true;
    } catch {
      // Not a FinalizationRegistry.
    }
  }
  return false;
}

function isPlainRecord(value) {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    if (value instanceof Error) return false;
    if (hasExoticBuiltinBrand(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== null && proto !== Object.prototype) return false;
    if (HAS_OWN(value, Symbol.toStringTag)) return false;
    return OBJ_TO_STRING.call(value) === '[object Object]';
  } catch {
    return false;
  }
}

function rejectOwnProto(value, seen = new Set()) {
  if (typeof value !== 'object' || value === null) return;
  if (seen.has(value)) throw new Error('circular JSON structure');
  seen.add(value);
  let hasProto = false;
  let keys;
  try {
    hasProto = HAS_OWN(value, '__proto__');
    if (!hasProto) keys = Object.keys(value);
  } catch {
    seen.delete(value);
    return;
  }
  if (hasProto) {
    seen.delete(value);
    throw new Error('JSON must not contain own __proto__ key');
  }
  for (const key of keys) {
    let child;
    try {
      child = value[key];
    } catch {
      continue;
    }
    rejectOwnProto(child, seen);
  }
  seen.delete(value);
}

export function npmSpawnSpec(platform = process.platform) {
  return platform === 'win32'
    ? { command: 'npm.cmd', shell: true }
    : { command: 'npm', shell: false };
}

export function parsePreparedConfigPath(stdout, destination) {
  if (typeof stdout !== 'string' || !stdout.trim()) {
    throw new Error('prepare-fixture produced empty stdout');
  }
  if (
    typeof destination !== 'string' ||
    !destination.trim() ||
    destination.includes('\0')
  ) {
    throw new Error('destination must be a non-empty path');
  }
  const lines = stdout
    .trim()
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const rawPath = lines.at(-1);
  if (!rawPath || rawPath.includes('\0')) {
    throw new Error('prepare-fixture did not output a valid config path');
  }
  const resolvedDest = path.resolve(destination);
  const resolvedConfig = path.resolve(rawPath);
  const rel = path.relative(resolvedDest, resolvedConfig);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error('prepare-fixture config path escapes temporary directory');
  }
  return resolvedConfig;
}

export function extractFixtureImagePath(config) {
  if (!isPlainRecord(config)) {
    throw new Error('fixture config must be a plain object');
  }
  rejectOwnProto(config);
  let mounts;
  try {
    mounts = HAS_OWN(config, 'mounts') ? config.mounts : undefined;
  } catch {
    mounts = undefined;
  }
  let first;
  let hasFirst = false;
  try {
    if (ARRAY_IS_ARRAY(mounts) && mounts.length > 0 && HAS_OWN(mounts, 0)) {
      first = mounts[0];
      hasFirst = true;
    }
  } catch {
    hasFirst = false;
  }
  if (!hasFirst) {
    throw new Error('fixture config must contain at least one mount');
  }
  if (!isPlainRecord(first)) {
    throw new Error('fixture config mount[0] must be a plain object');
  }
  let imagePath;
  try {
    imagePath = HAS_OWN(first, 'path') ? first.path : undefined;
  } catch {
    imagePath = undefined;
  }
  if (
    typeof imagePath !== 'string' ||
    !imagePath.trim() ||
    imagePath.includes('\0')
  ) {
    throw new Error('fixture config mount[0].path must be a non-empty string');
  }
  return imagePath;
}

async function readJsonFatal(filePath) {
  const bytes = await readFile(filePath);
  const parsed = JSON.parse(UTF8_FATAL.decode(bytes));
  rejectOwnProto(parsed);
  return parsed;
}

function runCli(cli, args) {
  const result = spawnSync(process.execPath, [cli, ...args], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    const detail = `${result.stderr ?? ''}${result.stdout ?? ''}`.trim();
    throw new Error(
      `knolo CLI exited with status ${String(result.status)}${detail ? `: ${detail}` : ''}`
    );
  }
  return result.stdout;
}

export async function runQueryFixture() {
  if (!existsSync(coreDist)) {
    const spec = npmSpawnSpec();
    const build = spawnSync(
      spec.command,
      ['run', 'build', '--workspace', '@knolo/core'],
      { cwd: repoRoot, stdio: 'inherit', shell: spec.shell }
    );
    if (build.error) throw build.error;
    if (build.status !== 0) {
      throw new Error(
        `@knolo/core build exited with status ${String(build.status)}`
      );
    }
  }

  const destination = await mkdtemp(path.join(os.tmpdir(), 'knolo-skill-'));
  try {
    const prepared = spawnSync(
      process.execPath,
      [
        path.join(repoRoot, 'examples/google_adk_python/prepare-fixture.mjs'),
        destination,
      ],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    if (prepared.error) throw prepared.error;
    if (prepared.status !== 0) {
      const detail = `${prepared.stderr ?? ''}${prepared.stdout ?? ''}`.trim();
      throw new Error(
        `prepare-fixture exited with status ${String(prepared.status)}${detail ? `: ${detail}` : ''}`
      );
    }

    const configPath = parsePreparedConfigPath(prepared.stdout, destination);
    const config = await readJsonFatal(configPath);
    const imagePath = extractFixtureImagePath(config);
    const cli = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');

    const verified = JSON.parse(runCli(cli, ['verify', imagePath]));
    if (verified.verified !== true) {
      throw new Error('verify did not accept the fixture image');
    }

    const receiptPath = path.join(destination, 'query-result.json');
    const queried = JSON.parse(
      runCli(cli, [
        'v5',
        'query',
        imagePath,
        'FROM chunk SEARCH "refunds" LIMIT 5',
        '--json',
        '--receipt',
        receiptPath,
      ])
    );
    const receipt = await readJsonFatal(receiptPath);
    const hit = queried.hits?.[0];
    if (!hit?.objectId) throw new Error('query returned no object id');
    if (queried.stateRoot !== verified.stateRoot) {
      throw new Error('query stateRoot does not match verify');
    }
    if (receipt.resultRoot !== queried.resultRoot) {
      throw new Error('receipt resultRoot does not match the query');
    }
    if (!String(hit.snippet).includes('refunds')) {
      throw new Error('query snippet did not include the fixture text');
    }

    return {
      verified: verified.verified,
      stateRoot: queried.stateRoot,
      resultRoot: queried.resultRoot,
      objectId: hit.objectId,
      receipt: 'integrity-check',
    };
  } finally {
    await rm(destination, { recursive: true, force: true });
  }
}

const isDirect =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirect) {
  runQueryFixture()
    .then((summary) => {
      process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
    })
    .catch((error) => {
      process.stderr.write(`${error?.message ?? String(error)}\n`);
      process.exit(1);
    });
}
