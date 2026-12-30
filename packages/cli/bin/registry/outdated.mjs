import { types } from 'node:util';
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
const CONTROL_CHAR_PATTERN = /[\u0000-\u001F\u007F-\u009F]/;
const MAX_OUTDATED_ARGS = 1024;

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ARRAY_ITER_NEXT = OBJ_GET_PROTO([][Symbol.iterator]()).next;
const STRING_ITER_NEXT = OBJ_GET_PROTO(''[Symbol.iterator]()).next;
const REGEXP_ITER_NEXT =
  typeof ''.matchAll === 'function'
    ? OBJ_GET_PROTO(''.matchAll(/a/g)).next
    : undefined;
const URL_SEARCH_PARAMS_HAS =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;
const SENTINEL_OBJ = {};
const WELL_KNOWN_SYMBOLS = new Set(
  Object.getOwnPropertyNames(Symbol)
    .map((key) => Symbol[key])
    .filter((sym) => typeof sym === 'symbol')
);
const DOM_EXCEPTION_GETTER = (() => {
  if (typeof DOMException !== 'function' || !DOMException.prototype) {
    return undefined;
  }
  let nullProbe;
  let objProbe;
  try {
    nullProbe = Object.setPrototypeOf(new DOMException(''), null);
    objProbe = Object.setPrototypeOf(new DOMException(''), Object.prototype);
  } catch {
    return undefined;
  }
  const plainEmpty = {};
  const plainSpoof = { name: 'x', message: 'y', code: 1 };
  for (const prop of ['name', 'message', 'code']) {
    const getter = Object.getOwnPropertyDescriptor(
      DOMException.prototype,
      prop
    )?.get;
    if (typeof getter !== 'function') continue;
    let throwsOnEmpty = false;
    let throwsOnSpoof = false;
    try {
      REFLECT_APPLY(getter, plainEmpty, []);
    } catch {
      throwsOnEmpty = true;
    }
    try {
      REFLECT_APPLY(getter, plainSpoof, []);
    } catch {
      throwsOnSpoof = true;
    }
    if (!throwsOnEmpty || !throwsOnSpoof) continue;
    try {
      REFLECT_APPLY(getter, nullProbe, []);
      REFLECT_APPLY(getter, objProbe, []);
      return getter;
    } catch {
      // getter does not succeed on stripped DOMException
    }
  }
  return undefined;
})();
const DOM_EXCEPTION_BRAND_SYMBOLS = (() => {
  if (typeof DOMException !== 'function') return [];
  try {
    return Object.getOwnPropertySymbols(new DOMException('')).filter(
      (sym) => !WELL_KNOWN_SYMBOLS.has(sym)
    );
  } catch {
    return [];
  }
})();

function hasDomExceptionBrand(value) {
  if (DOM_EXCEPTION_GETTER) {
    try {
      REFLECT_APPLY(DOM_EXCEPTION_GETTER, value, []);
      return true;
    } catch {
      // not a DOMException via prototype brand getter
    }
  }
  for (const sym of DOM_EXCEPTION_BRAND_SYMBOLS) {
    try {
      if (REFLECT_APPLY(HAS_OWN, value, [sym])) {
        return true;
      }
    } catch {
      return true;
    }
  }
  return false;
}

function protoGetter(ctorName, prop) {
  const ctor = globalThis[ctorName];
  if (typeof ctor !== 'function' || !ctor.prototype) return undefined;
  return Object.getOwnPropertyDescriptor(ctor.prototype, prop)?.get;
}

const EXTRA_BRAND_PROBES = [
  [WEAK_REF_DEREF, []],
  [FINALIZATION_REGISTRY_UNREGISTER, [SENTINEL_OBJ]],
  [ARRAY_ITER_NEXT, []],
  [STRING_ITER_NEXT, []],
  [REGEXP_ITER_NEXT, []],
  [URL_SEARCH_PARAMS_HAS, ['']],
  [protoGetter('URL', 'href'), []],
  [protoGetter('AbortController', 'signal'), []],
];

const SYMBOL_WEB_BRAND_PROBES = [
  [protoGetter('AbortSignal', 'aborted'), []],
  [protoGetter('Blob', 'size'), []],
  [protoGetter('TextEncoder', 'encoding'), []],
  [protoGetter('TextDecoder', 'encoding'), []],
  [protoGetter('ReadableStream', 'locked'), []],
];

function isArraySafe(value) {
  try {
    return ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
}

function isExoticBuiltIn(value) {
  try {
    if (
      types.isDate(value) ||
      types.isMap(value) ||
      types.isSet(value) ||
      types.isWeakMap(value) ||
      types.isWeakSet(value) ||
      types.isMapIterator(value) ||
      types.isSetIterator(value) ||
      types.isRegExp(value) ||
      types.isNativeError(value) ||
      types.isPromise(value) ||
      types.isArrayBufferView(value) ||
      types.isAnyArrayBuffer(value) ||
      types.isBoxedPrimitive(value) ||
      types.isArgumentsObject(value) ||
      types.isModuleNamespaceObject(value) ||
      types.isGeneratorObject(value) ||
      types.isExternal(value)
    ) {
      return true;
    }
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  let hasOwnSymbols = false;
  try {
    hasOwnSymbols = Object.getOwnPropertySymbols(value).length > 0;
  } catch {
    return true;
  }
  if (hasOwnSymbols) {
    for (const [probe, args] of SYMBOL_WEB_BRAND_PROBES) {
      if (!probe) continue;
      try {
        REFLECT_APPLY(probe, value, args);
        return true;
      } catch {
        /* not this exotic brand */
      }
    }
  }
  for (const [probe, args] of EXTRA_BRAND_PROBES) {
    if (!probe) continue;
    try {
      REFLECT_APPLY(probe, value, args);
      return true;
    } catch {
      /* not this exotic brand */
    }
  }
  if (hasDomExceptionBrand(value)) {
    return true;
  }
  return false;
}

function isRecordSafe(value) {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTO(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !isExoticBuiltIn(value);
  } catch {
    return false;
  }
}

function readOwnStrict(record, key, errorMessage) {
  try {
    if (!REFLECT_APPLY(HAS_OWN, record, [key])) return undefined;
    return record[key];
  } catch {
    throw new Error(errorMessage);
  }
}

function ownKeysSafe(record) {
  try {
    return Object.keys(record);
  } catch {
    return null;
  }
}

export async function runHubOutdated(args, options = {}) {
  if (options !== undefined && !isRecordSafe(options)) {
    throw new Error('runHubOutdated options must be an object.');
  }
  const opts = options ?? {};
  const optErr = 'runHubOutdated options must be an object.';
  const rawEnv = readOwnStrict(opts, 'env', optErr);
  const env = rawEnv !== undefined ? rawEnv : process.env;
  const rawFetchImpl = readOwnStrict(opts, 'fetchImpl', optErr);
  const fetchImpl =
    rawFetchImpl !== undefined ? rawFetchImpl : globalThis.fetch;
  const rawCwd = readOwnStrict(opts, 'cwd', optErr);
  const cwd = rawCwd !== undefined ? rawCwd : process.cwd();
  const homeDir = readOwnStrict(opts, 'homeDir', optErr);
  const rawPrint = readOwnStrict(opts, 'print', optErr);
  const print = rawPrint !== undefined ? rawPrint : console.log;

  const flags = parseOutdatedArgs(args);
  const targetPath = lockfilePath(cwd);
  const lockfile = await readLockfile(targetPath, { required: true });
  if (!isRecordSafe(lockfile)) {
    throw new Error(`${LOCKFILE_NAME} must be an object.`);
  }
  const rawPacks = readOwnStrict(
    lockfile,
    'packs',
    `${LOCKFILE_NAME}.packs must be an object.`
  );
  const packs = rawPacks === undefined ? {} : rawPacks;
  if (!isRecordSafe(packs)) {
    throw new Error(`${LOCKFILE_NAME}.packs must be an object.`);
  }
  const names = ownKeysSafe(packs);
  if (!names) {
    throw new Error(`${LOCKFILE_NAME}.packs must be an object.`);
  }

  const registry = resolveOutdatedRegistry(
    readOwnStrict(
      lockfile,
      'registry',
      `${LOCKFILE_NAME}.registry could not be read.`
    ),
    flags.registry,
    env
  );
  const headers = await optionalHubHeaders(registry, { env, homeDir });
  names.sort();
  const rows = [];
  for (const name of names) {
    const pinned = pinFromEntry(
      name,
      readOwnStrict(
        packs,
        name,
        `Lockfile entry ${name} needs a version and sha256.`
      )
    );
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
  const entryErr = `Lockfile entry ${name} needs a version and sha256.`;
  if (!isRecordSafe(entry)) {
    throw new Error(entryErr);
  }
  const version = readOwnStrict(entry, 'version', entryErr);
  const sha256 = readOwnStrict(entry, 'sha256', entryErr);
  if (
    typeof version !== 'string' ||
    typeof sha256 !== 'string' ||
    !SHA256_PATTERN.test(sha256)
  ) {
    throw new Error(entryErr);
  }
  return {
    publisher: parsed.publisher,
    slug: parsed.slug,
    version,
    sha256,
  };
}

function latestFromBody(name, body) {
  const latestErr = `Registry returned an invalid latest version for ${name}.`;
  if (!isRecordSafe(body)) {
    throw new Error(latestErr);
  }
  const latest = readOwnStrict(body, 'latest', latestErr);
  if (!isRecordSafe(latest)) {
    throw new Error(latestErr);
  }
  const version = readOwnStrict(latest, 'version', latestErr);
  const sha256 = readOwnStrict(latest, 'sha256', latestErr);
  const yanked = readOwnStrict(latest, 'yanked', latestErr);
  if (
    typeof version !== 'string' ||
    typeof sha256 !== 'string' ||
    !SHA256_PATTERN.test(sha256) ||
    (yanked !== undefined && typeof yanked !== 'boolean')
  ) {
    throw new Error(latestErr);
  }
  return {
    version,
    sha256,
    yanked: yanked === true,
  };
}

export function classifyPin(pinned, latest) {
  if (!isRecordSafe(pinned) || !isRecordSafe(latest)) {
    throw new Error('classifyPin requires pinned and latest objects.');
  }
  const yanked = readOwnStrict(
    latest,
    'yanked',
    'classifyPin requires boolean yanked when present.'
  );
  if (yanked !== undefined && typeof yanked !== 'boolean') {
    throw new Error('classifyPin requires boolean yanked when present.');
  }
  if (yanked === true) return 'yanked';
  const fieldErr = 'classifyPin requires string version and sha256 fields.';
  const pinnedVersion = readOwnStrict(pinned, 'version', fieldErr);
  const latestVersion = readOwnStrict(latest, 'version', fieldErr);
  const pinnedSha256 = readOwnStrict(pinned, 'sha256', fieldErr);
  const latestSha256 = readOwnStrict(latest, 'sha256', fieldErr);
  if (
    typeof pinnedVersion !== 'string' ||
    typeof latestVersion !== 'string' ||
    typeof pinnedSha256 !== 'string' ||
    typeof latestSha256 !== 'string'
  ) {
    throw new Error('classifyPin requires string version and sha256 fields.');
  }
  if (pinnedVersion !== latestVersion) {
    const pinVersion = parseDottedVersion(pinnedVersion);
    const latestParsed = parseDottedVersion(latestVersion);
    if (!pinVersion || !latestParsed) return 'uncomparable';
    const order = compareDottedVersion(pinVersion, latestParsed);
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
    throw new Error('Usage: knolo outdated [--json] [--registry <url>]');
  }
  let argCount = 0;
  try {
    argCount = args.length;
  } catch {
    throw new Error('Usage: knolo outdated [--json] [--registry <url>]');
  }
  if (
    typeof argCount !== 'number' ||
    Object.is(argCount, -0) ||
    !Number.isSafeInteger(argCount) ||
    argCount < 0 ||
    argCount > MAX_OUTDATED_ARGS
  ) {
    throw new Error('Usage: knolo outdated [--json] [--registry <url>]');
  }
  if (argCount > 0) {
    try {
      if (
        !REFLECT_APPLY(HAS_OWN, args, [0]) ||
        !REFLECT_APPLY(HAS_OWN, args, [argCount - 1])
      ) {
        throw new Error('sparse');
      }
    } catch {
      throw new Error('Usage: knolo outdated [--json] [--registry <url>]');
    }
  }
  const flags = Object.create(null);
  for (let index = 0; index < argCount; index += 1) {
    let arg;
    try {
      if (!Object.is(args.length, argCount)) {
        throw new Error('mutated');
      }
      if (!REFLECT_APPLY(HAS_OWN, args, [index])) {
        throw new Error('sparse');
      }
      arg = args[index];
    } catch {
      throw new Error('Usage: knolo outdated [--json] [--registry <url>]');
    }
    if (typeof arg !== 'string' || CONTROL_CHAR_PATTERN.test(arg)) {
      throw new Error('Usage: knolo outdated [--json] [--registry <url>]');
    }
    if (arg === '--json') {
      flags.json = true;
      continue;
    }
    if (arg === '--registry') {
      if (REFLECT_APPLY(HAS_OWN, flags, ['registry']))
        throw new Error(`Duplicate flag for outdated: ${arg}`);
      let hasVal = false;
      let value;
      try {
        hasVal =
          index + 1 < argCount && REFLECT_APPLY(HAS_OWN, args, [index + 1]);
        value = hasVal ? args[index + 1] : undefined;
      } catch {
        throw new Error(`Missing value for ${arg}`);
      }
      if (
        !hasVal ||
        typeof value !== 'string' ||
        !value.trim() ||
        CONTROL_CHAR_PATTERN.test(value) ||
        value.startsWith('--') ||
        (value.startsWith('-') && value.length > 1)
      ) {
        throw new Error(`Missing value for ${arg}`);
      }
      flags.registry = value;
      index += 1;
      continue;
    }
    if (arg.startsWith('--') || (arg.startsWith('-') && arg.length > 1))
      throw new Error(`Unknown flag for outdated: ${arg}`);
    throw new Error('Usage: knolo outdated [--json] [--registry <url>]');
  }
  let endCount;
  try {
    endCount = args.length;
  } catch {
    throw new Error('Usage: knolo outdated [--json] [--registry <url>]');
  }
  if (!Object.is(endCount, argCount)) {
    throw new Error('Usage: knolo outdated [--json] [--registry <url>]');
  }
  return flags;
}
