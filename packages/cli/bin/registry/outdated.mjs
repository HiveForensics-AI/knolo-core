import {
  normalizeRegistryUrl,
  registryApiUrl,
  resolveRegistryUrl,
} from './config.mjs';
import { optionalHubHeaders } from './commands.mjs';
import { getJson } from './http.mjs';
import { LOCKFILE_NAME, lockfilePath, readLockfile } from './lockfile.mjs';
import { parsePackName } from './specs.mjs';

const SHA256_PATTERN = /^[0-9a-f]{64}$/;
const VERSION_PATTERN = /^(\d+)\.(\d+)\.(\d+)$/;
const CONTROL_CHAR_PATTERN = /[\u0000-\u001f\u007f]/;

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const ERROR_IS_ERROR =
  typeof Error.isError === 'function' ? Error.isError : undefined;
const PROMISE_THEN = Promise.prototype.then;
const WEAKREF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const SENTINEL_OBJ = {};
const NOOP = () => {};

function isArraySafe(value) {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function hasExoticBrand(value) {
  try {
    Reflect.apply(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    // not a Promise
  }
  if (WEAKREF_DEREF) {
    try {
      Reflect.apply(WEAKREF_DEREF, value, []);
      return true;
    } catch {
      // not a WeakRef
    }
  }
  if (FINALIZATION_UNREGISTER) {
    try {
      Reflect.apply(FINALIZATION_UNREGISTER, value, [SENTINEL_OBJ]);
      return true;
    } catch {
      // not a FinalizationRegistry
    }
  }
  return false;
}

function isPlainRecord(value) {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    if (ERROR_IS_ERROR && ERROR_IS_ERROR(value)) return false;
    if (value instanceof Error) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      const grandProto = Object.getPrototypeOf(proto);
      if (grandProto !== null) return false;
      if (Reflect.apply(HAS_OWN, proto, [Symbol.toStringTag])) return false;
    }
    if (Reflect.apply(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (Reflect.apply(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    if (hasExoticBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function own(record, key) {
  return Object.hasOwn(record, key) ? record[key] : undefined;
}

function isValidVersionString(value) {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    !CONTROL_CHAR_PATTERN.test(value)
  );
}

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
  const names = Object.keys(packs).sort();
  const rows = [];
  for (const name of names) {
    const pinned = pinFromEntry(name, packs[name]);
    const url = registryApiUrl(registry, [
      'packs',
      pinned.publisher,
      pinned.slug,
    ]);
    const body = await getJson(url, { fetchImpl, headers });
    const latest = latestFromBody(name, body);
    rows.push({
      name,
      pinned: { version: pinned.version, sha256: pinned.sha256 },
      latest: { version: latest.version, sha256: latest.sha256 },
      status: classifyPin(pinned, latest),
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
  if (!isPlainRecord(entry)) {
    throw new Error(`Lockfile entry ${name} needs a version and sha256.`);
  }
  const version = own(entry, 'version');
  const sha256 = own(entry, 'sha256');
  if (
    !isValidVersionString(version) ||
    typeof sha256 !== 'string' ||
    !SHA256_PATTERN.test(sha256)
  ) {
    throw new Error(`Lockfile entry ${name} needs a version and sha256.`);
  }
  return {
    publisher: parsed.publisher,
    slug: parsed.slug,
    version,
    sha256,
  };
}

function latestFromBody(name, body) {
  const latest = isPlainRecord(body) ? own(body, 'latest') : undefined;
  if (!isPlainRecord(latest)) {
    throw new Error(`Registry returned an invalid latest version for ${name}.`);
  }
  const version = own(latest, 'version');
  const sha256 = own(latest, 'sha256');
  const yanked = own(latest, 'yanked');
  if (
    !isValidVersionString(version) ||
    typeof sha256 !== 'string' ||
    !SHA256_PATTERN.test(sha256) ||
    (yanked !== undefined && typeof yanked !== 'boolean')
  ) {
    throw new Error(`Registry returned an invalid latest version for ${name}.`);
  }
  return {
    version,
    sha256,
    yanked: yanked === true,
  };
}

export function classifyPin(pinned, latest) {
  if (!isPlainRecord(pinned) || !isPlainRecord(latest)) {
    throw new Error('Pin classification inputs must be plain objects.');
  }
  const pinnedVersion = own(pinned, 'version');
  const pinnedSha256 = own(pinned, 'sha256');
  const latestVersion = own(latest, 'version');
  const latestSha256 = own(latest, 'sha256');
  const latestYanked = own(latest, 'yanked');
  if (
    !isValidVersionString(pinnedVersion) ||
    typeof pinnedSha256 !== 'string' ||
    !SHA256_PATTERN.test(pinnedSha256) ||
    !isValidVersionString(latestVersion) ||
    typeof latestSha256 !== 'string' ||
    !SHA256_PATTERN.test(latestSha256) ||
    (latestYanked !== undefined && typeof latestYanked !== 'boolean')
  ) {
    throw new Error('Pin classification entries need valid version and sha256.');
  }
  if (latestYanked === true) return 'yanked';
  if (pinnedVersion !== latestVersion) {
    const pinVersion = parseDottedVersion(pinnedVersion);
    const parsedLatest = parseDottedVersion(latestVersion);
    if (!pinVersion || !parsedLatest) return 'uncomparable';
    const order = compareDottedVersion(pinVersion, parsedLatest);
    if (order < 0) return 'newer';
    if (order > 0) return 'ahead';
  }
  return pinnedSha256 === latestSha256 ? 'current' : 'pin-mismatch';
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
  if (!isArraySafe(args)) {
    throw new Error('Outdated arguments must be an array of strings.');
  }
  let len;
  try {
    len = args.length;
  } catch {
    throw new Error('Outdated arguments must be an array of strings.');
  }
  if (!Number.isSafeInteger(len) || len < 0 || Object.is(len, -0)) {
    throw new Error('Outdated arguments must be an array of strings.');
  }
  const flags = Object.create(null);
  for (let index = 0; index < len; index += 1) {
    let hasArg;
    let arg;
    try {
      hasArg = Object.hasOwn(args, index);
      arg = hasArg ? args[index] : undefined;
    } catch {
      throw new Error('Outdated arguments must be strings.');
    }
    if (!hasArg || typeof arg !== 'string') {
      throw new Error('Outdated arguments must be strings.');
    }
    if (arg.includes('\0')) {
      throw new Error('Outdated arguments must not contain NUL bytes.');
    }
    if (arg === '--json') {
      flags.json = true;
      continue;
    }
    if (arg === '--registry') {
      if (Object.hasOwn(flags, 'registry'))
        throw new Error(`Duplicate flag for outdated: ${arg}`);
      let hasVal = false;
      let value;
      try {
        hasVal = index + 1 < len && Object.hasOwn(args, index + 1);
        value = hasVal ? args[index + 1] : undefined;
      } catch {
        throw new Error(`Missing value for ${arg}`);
      }
      if (!hasVal || typeof value !== 'string')
        throw new Error(`Missing value for ${arg}`);
      if (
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
  let endLen;
  try {
    endLen = args.length;
  } catch {
    throw new Error('Outdated arguments must not mutate during parsing.');
  }
  if (endLen !== len) {
    throw new Error('Outdated arguments must not mutate during parsing.');
  }
  return flags;
}
