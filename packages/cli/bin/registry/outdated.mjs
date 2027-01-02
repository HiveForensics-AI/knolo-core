import {
  normalizeRegistryUrl,
  registryApiUrl,
  resolveRegistryUrl,
} from './config.mjs';
import { getHubPackManifest, optionalHubHeaders } from './commands.mjs';
import { getJson } from './http.mjs';
import { LOCKFILE_NAME, lockfilePath, readLockfile } from './lockfile.mjs';
import { parsePackName } from './specs.mjs';

const SHA256_PATTERN = /^[0-9a-f]{64}$/;
const VERSION_PATTERN = /^(\d+)\.(\d+)\.(\d+)$/;

export async function runHubOutdated(
  args,
  {
    env = process.env,
    fetchImpl = globalThis.fetch,
    cwd = process.cwd(),
    homeDir,
    print = console.log,
  } = {}
) {
  const flags = parseOutdatedArgs(args);
  const targetPath = lockfilePath(cwd);
  const lockfile = await readLockfile(targetPath, { required: true });
  const packs = lockfile.packs ?? {};
  if (!packs || typeof packs !== 'object' || Array.isArray(packs)) {
    throw new Error(`${LOCKFILE_NAME}.packs must be an object.`);
  }

  const registry = resolveOutdatedRegistry(
    lockfile.registry,
    flags.registry,
    env
  );
  const headers = await optionalHubHeaders(registry, { env, homeDir });
  const request = { fetchImpl, headers };
  const names = Object.keys(packs).sort();
  const rows = [];
  for (const name of names) {
    const pinned = pinFromEntry(name, packs[name]);
    const url = registryApiUrl(registry, [
      'packs',
      pinned.publisher,
      pinned.slug,
    ]);
    const body = await getJson(url, request);
    const latest = latestFromBody(name, body);
    const pinYanked =
      pinned.version !== latest.version &&
      (await getHubPackManifest(registry, pinned, request)).yanked;
    rows.push({
      name,
      pinned: { version: pinned.version, sha256: pinned.sha256 },
      latest: { version: latest.version, sha256: latest.sha256 },
      status: pinYanked ? 'pin-yanked' : classifyPin(pinned, latest),
    });
  }

  const report = { registry, packs: rows };
  if (flags.json) print(JSON.stringify(report, null, 2));
  else {
    const visible = rows.filter((row) => row.status !== 'current');
    if (visible.length > 0) print(renderTable(visible));
  }
  return {
    exitCode: rows.every((row) => row.status === 'current') ? 0 : 1,
    report,
  };
}

function resolveOutdatedRegistry(lockRegistry, requested, env) {
  const locked =
    typeof lockRegistry === 'string'
      ? normalizeRegistryUrl(lockRegistry)
      : undefined;
  const flag =
    requested === undefined ? undefined : normalizeRegistryUrl(requested);
  if (locked && flag && locked !== flag) {
    throw new Error(`Lockfile registry is ${locked}; refusing to ask ${flag}.`);
  }
  if (locked) return locked;
  return resolveRegistryUrl({ value: flag, env });
}

function pinFromEntry(name, entry) {
  const parsed = parsePackName(name);
  if (parsed.name !== name)
    throw new Error(`Lockfile pack name is invalid: ${name}.`);
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    throw new Error(`Lockfile entry ${name} needs a version and sha256.`);
  }
  if (typeof entry.version !== 'string' || !SHA256_PATTERN.test(entry.sha256)) {
    throw new Error(`Lockfile entry ${name} needs a version and sha256.`);
  }
  return {
    name,
    publisher: parsed.publisher,
    slug: parsed.slug,
    version: entry.version,
    sha256: entry.sha256,
  };
}

function latestFromBody(name, body) {
  const latest = body?.latest;
  if (!latest || typeof latest !== 'object' || Array.isArray(latest)) {
    throw new Error(`Registry returned an invalid latest version for ${name}.`);
  }
  if (
    typeof latest.version !== 'string' ||
    !SHA256_PATTERN.test(latest.sha256)
  ) {
    throw new Error(`Registry returned an invalid latest version for ${name}.`);
  }
  return {
    version: latest.version,
    sha256: latest.sha256,
    yanked: latest.yanked === true,
  };
}

export function classifyPin(pinned, latest) {
  if (latest.yanked) return 'yanked';
  if (pinned.version !== latest.version) {
    const pinVersion = parseDottedVersion(pinned.version);
    const latestVersion = parseDottedVersion(latest.version);
    if (!pinVersion || !latestVersion) return 'uncomparable';
    const order = compareDottedVersion(pinVersion, latestVersion);
    if (order < 0) return 'newer';
    if (order > 0) return 'ahead';
  }
  return pinned.sha256 === latest.sha256 ? 'current' : 'pin-mismatch';
}

function parseDottedVersion(value) {
  const match = VERSION_PATTERN.exec(value);
  if (!match) return null;
  // Version components are decimal integers, not floating-point quantities.
  // Adjacent large versions must not round to the same value (or Infinity).
  return [BigInt(match[1]), BigInt(match[2]), BigInt(match[3])];
}

function compareDottedVersion(left, right) {
  for (let index = 0; index < 3; index += 1) {
    if (left[index] !== right[index])
      return left[index] < right[index] ? -1 : 1;
  }
  return 0;
}

function renderTable(rows) {
  const header = ['NAME', 'PINNED', 'LATEST', 'STATUS'];
  const body = rows.map((row) => [
    row.name,
    row.pinned.version,
    row.latest.version,
    row.status,
  ]);
  const widths = header.map((label, index) => {
    let width = label.length;
    for (const cells of body) {
      if (cells[index].length > width) width = cells[index].length;
    }
    return width;
  });
  const line = (cells) =>
    cells
      .map((cell, index) => cell.padEnd(widths[index]))
      .join('  ')
      .trimEnd();
  return [line(header), ...body.map(line)].join('\n');
}

function parseOutdatedArgs(args) {
  if (!Array.isArray(args)) {
    throw new Error('Outdated arguments must be an array of strings.');
  }
  const flags = Object.create(null);
  for (let index = 0; index < args.length; index += 1) {
    if (!Object.hasOwn(args, index) || typeof args[index] !== 'string') {
      throw new Error('Outdated arguments must be strings.');
    }
    const arg = args[index];
    if (arg.includes('\0')) {
      throw new Error('Outdated arguments must not contain NUL bytes.');
    }
    if (arg === '--json') {
      flags.json = true;
      continue;
    }
    if (arg === '--registry') {
      if (flags.registry !== undefined)
        throw new Error(`Duplicate flag for outdated: ${arg}`);
      const hasValue = Object.hasOwn(args, index + 1);
      const value = hasValue ? args[index + 1] : undefined;
      if (
        !hasValue ||
        typeof value !== 'string' ||
        !value.trim() ||
        value.includes('\0') ||
        value.startsWith('--') ||
        (value.startsWith('-') && value.length > 1)
      )
        throw new Error(`Missing value for ${arg}`);
      flags.registry = value;
      index += 1;
      continue;
    }
    if (arg.startsWith('--') || (arg.startsWith('-') && arg.length > 1))
      throw new Error(`Unknown flag for outdated: ${arg}`);
    throw new Error('Usage: knolo outdated [--json] [--registry <url>]');
  }
  return flags;
}
