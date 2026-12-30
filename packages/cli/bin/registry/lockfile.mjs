import { randomUUID } from 'node:crypto';
import {
  closeSync,
  constants as fsConstants,
  fstatSync,
  openSync,
  readSync,
} from 'node:fs';
import { mkdir, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { types } from 'node:util';

export const LOCKFILE_NAME = 'knolo.lock.json';

export function lockfilePath(cwd = process.cwd()) {
  if (typeof cwd !== 'string' || !cwd.trim() || cwd.includes('\0')) {
    throw new Error(`${LOCKFILE_NAME} directory must be a non-empty string.`);
  }
  return path.resolve(cwd, LOCKFILE_NAME);
}

const SHA256_HEX_PATTERN = /^[0-9a-f]{64}$/;
const MAX_LOCKFILE_BYTES = 16 * 1024 * 1024;
const LOCKFILE_CHUNK_BYTES = 65536;
const RESERVED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const FATAL_UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const WEAKREF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const FINALIZATION_SENTINEL = {};

function isArraySafe(value) {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function isExoticBuiltIn(value) {
  try {
    if (
      types.isNativeError(value) ||
      types.isDate(value) ||
      types.isMap(value) ||
      types.isSet(value) ||
      types.isRegExp(value) ||
      types.isPromise(value) ||
      types.isWeakMap(value) ||
      types.isWeakSet(value) ||
      types.isBoxedPrimitive(value) ||
      types.isArrayBuffer(value) ||
      types.isSharedArrayBuffer(value) ||
      types.isDataView(value) ||
      types.isTypedArray(value) ||
      types.isArgumentsObject(value) ||
      types.isGeneratorObject(value) ||
      types.isMapIterator(value) ||
      types.isSetIterator(value) ||
      types.isModuleNamespaceObject(value)
    ) {
      return true;
    }
    if (HAS_OWN.call(value, Symbol.toStringTag)) return true;
    if (OBJ_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  if (WEAKREF_DEREF) {
    try {
      WEAKREF_DEREF.call(value);
      return true;
    } catch {
      // Not a WeakRef.
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, FINALIZATION_SENTINEL);
      return true;
    } catch {
      // Not a FinalizationRegistry.
    }
  }
  return false;
}

function isNonArrayObjectSafe(value) {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    Object.getPrototypeOf(value);
  } catch {
    return false;
  }
  return !isExoticBuiltIn(value);
}

function readOwnSafe(obj, key) {
  if (!obj || typeof obj !== 'object') {
    return { ok: true, has: false, value: undefined };
  }
  try {
    if (!HAS_OWN.call(obj, key)) {
      return { ok: true, has: false, value: undefined };
    }
    return { ok: true, has: true, value: obj[key] };
  } catch {
    return { ok: false, has: false, value: undefined };
  }
}

function readUpdateParams(input) {
  if (input === undefined) {
    return {
      cwd: process.cwd(),
      registry: undefined,
      manifest: undefined,
      force: false,
    };
  }
  if (!isNonArrayObjectSafe(input)) {
    throw new Error('Invalid lockfile update options.');
  }
  const cwdProp = readOwnSafe(input, 'cwd');
  const registryProp = readOwnSafe(input, 'registry');
  const manifestProp = readOwnSafe(input, 'manifest');
  const forceProp = readOwnSafe(input, 'force');
  if (!cwdProp.ok || !registryProp.ok || !manifestProp.ok || !forceProp.ok) {
    throw new Error('Invalid lockfile update options.');
  }
  const cwd =
    cwdProp.has && cwdProp.value !== undefined ? cwdProp.value : process.cwd();
  if (typeof cwd !== 'string' || !cwd.trim() || cwd.includes('\0')) {
    throw new Error(`${LOCKFILE_NAME} directory must be a non-empty string.`);
  }
  if (
    registryProp.has &&
    registryProp.value !== undefined &&
    typeof registryProp.value !== 'string'
  ) {
    throw new Error(`${LOCKFILE_NAME}.registry must be a string.`);
  }
  return {
    cwd,
    registry: registryProp.has ? registryProp.value : undefined,
    manifest: manifestProp.has ? manifestProp.value : undefined,
    force:
      forceProp.has && forceProp.value !== undefined
        ? Boolean(forceProp.value)
        : false,
  };
}

export function cachePath(homeDir, sha256) {
  if (
    typeof homeDir !== 'string' ||
    !homeDir.trim() ||
    homeDir.includes('\0')
  ) {
    throw new Error('Invalid home directory for cache path.');
  }
  if (typeof sha256 !== 'string' || !SHA256_HEX_PATTERN.test(sha256)) {
    throw new Error('Invalid sha256 digest for cache path.');
  }
  return path.join(homeDir, '.knolo', 'cache', 'sha256', `${sha256}.knolo`);
}

export async function validateLockfileUpdate(input = {}) {
  const { cwd, registry, manifest, force } = readUpdateParams(input);
  let manifestName;
  let manifestVersion;
  let manifestSha256;
  let manifestStateRoot;
  let manifestLicense;
  let hasStateRoot = false;
  let hasLicense = false;
  let validManifest = false;
  if (isNonArrayObjectSafe(manifest)) {
    const nameProp = readOwnSafe(manifest, 'name');
    const versionProp = readOwnSafe(manifest, 'version');
    const shaProp = readOwnSafe(manifest, 'sha256');
    const rootProp = readOwnSafe(manifest, 'stateRoot');
    const licenseProp = readOwnSafe(manifest, 'license');
    if (
      nameProp.ok &&
      versionProp.ok &&
      shaProp.ok &&
      rootProp.ok &&
      licenseProp.ok
    ) {
      manifestName = nameProp.value;
      manifestVersion = versionProp.value;
      manifestSha256 = shaProp.value;
      hasStateRoot = rootProp.has;
      manifestStateRoot = rootProp.value;
      hasLicense = licenseProp.has;
      manifestLicense = licenseProp.value;
      validManifest =
        nameProp.has &&
        typeof manifestName === 'string' &&
        Boolean(manifestName.trim()) &&
        !RESERVED_KEYS.has(manifestName) &&
        versionProp.has &&
        typeof manifestVersion === 'string' &&
        shaProp.has &&
        typeof manifestSha256 === 'string';
    }
  }
  if (!validManifest) {
    throw new Error('Invalid pack manifest for lockfile update.');
  }
  const targetPath = lockfilePath(cwd);
  const current = await readLockfile(targetPath);
  if (current.registry && current.registry !== registry && !force) {
    throw new Error(
      `Lockfile registry is ${current.registry}; refusing to mix registries without --force.`
    );
  }

  const packs = isNonArrayObjectSafe(current.packs) ? current.packs : {};
  const existingProp = readOwnSafe(packs, manifestName);
  const existing =
    existingProp.ok && existingProp.has ? existingProp.value : undefined;
  const existingShaProp = isNonArrayObjectSafe(existing)
    ? readOwnSafe(existing, 'sha256')
    : { ok: true, has: false, value: undefined };
  const existingSha256 =
    existingShaProp.ok && existingShaProp.has
      ? existingShaProp.value
      : undefined;
  if (existingSha256 && existingSha256 !== manifestSha256 && !force) {
    throw new Error(
      `Lockfile already pins ${manifestName} to a different digest; use --force to replace it.`
    );
  }

  const entry = {
    version: manifestVersion,
    sha256: manifestSha256,
    ...(hasStateRoot && manifestStateRoot !== undefined
      ? { stateRoot: manifestStateRoot }
      : {}),
    ...(hasLicense && manifestLicense !== undefined
      ? { license: manifestLicense }
      : {}),
  };
  return { targetPath, current, entry, packs, name: manifestName };
}

export async function upsertLockfile(input = {}) {
  const staged = await stageLockfileUpdate(input);
  try {
    await rename(staged.tempPath, staged.path);
  } finally {
    await unlink(staged.tempPath).catch(() => {});
  }
  return { path: staged.path, entry: staged.entry };
}

export async function stageLockfileUpdate(input = {}) {
  const params = readUpdateParams(input);
  const { targetPath, entry, packs, name } =
    await validateLockfileUpdate(params);
  const nextPacks = Object.create(null);
  if (isNonArrayObjectSafe(packs)) {
    let keys = [];
    try {
      keys = Object.keys(packs);
    } catch {
      keys = [];
    }
    for (const key of keys) {
      if (RESERVED_KEYS.has(key)) continue;
      const prop = readOwnSafe(packs, key);
      if (prop.ok && prop.has) {
        nextPacks[key] = prop.value;
      }
    }
  }
  nextPacks[name] = entry;
  const next = {
    registry: params.registry,
    packs: nextPacks,
  };
  const tempPath = await writeJsonTemp(targetPath, next);
  return { path: targetPath, tempPath, entry };
}

export async function readLockfile(filePath, options = {}) {
  const reqProp = readOwnSafe(options, 'required');
  const required = Boolean(reqProp.ok && reqProp.has ? reqProp.value : false);
  if (
    typeof filePath !== 'string' ||
    !filePath.trim() ||
    filePath.includes('\0')
  ) {
    throw new Error(`${LOCKFILE_NAME} path must be a non-empty string.`);
  }
  let fd;
  let bytes;
  try {
    const openFlags = fsConstants.O_RDONLY | (fsConstants.O_NONBLOCK ?? 0);
    fd = openSync(filePath, openFlags);
  } catch (error) {
    if (error?.code === 'ENOENT') {
      if (required) throw new Error(`${LOCKFILE_NAME} is missing.`);
      return { packs: {} };
    }
    throw error;
  }
  try {
    const info = fstatSync(fd);
    if (!info.isFile()) {
      throw new Error(`${LOCKFILE_NAME} must be a regular file.`);
    }
    if (info.size > MAX_LOCKFILE_BYTES) {
      throw new Error(
        `${LOCKFILE_NAME} exceeds the maximum size limit (${MAX_LOCKFILE_BYTES} bytes).`
      );
    }
    const chunks = [];
    let total = 0;
    const scratch = new Uint8Array(LOCKFILE_CHUNK_BYTES);
    while (true) {
      const want = Math.min(
        LOCKFILE_CHUNK_BYTES,
        MAX_LOCKFILE_BYTES - total + 1
      );
      const bytesRead = readSync(fd, scratch, 0, want, null);
      if (bytesRead === 0) break;
      total += bytesRead;
      if (total > MAX_LOCKFILE_BYTES) {
        throw new Error(
          `${LOCKFILE_NAME} exceeds the maximum size limit (${MAX_LOCKFILE_BYTES} bytes).`
        );
      }
      const owned = new Uint8Array(bytesRead);
      owned.set(scratch.subarray(0, bytesRead));
      chunks.push(owned);
    }
    bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
  } finally {
    closeSync(fd);
  }
  let text;
  try {
    text = FATAL_UTF8_DECODER.decode(bytes);
  } catch {
    throw new Error(`${LOCKFILE_NAME} is not valid UTF-8.`);
  }
  let value;
  try {
    value = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error(`Invalid JSON in ${LOCKFILE_NAME}.`);
  }
  if (!value || typeof value !== 'object' || isArraySafe(value)) {
    throw new Error(`${LOCKFILE_NAME} must be a JSON object.`);
  }
  const rootProto = readOwnSafe(value, '__proto__');
  if (!rootProto.ok || rootProto.has) {
    throw new Error(`${LOCKFILE_NAME} must not contain __proto__.`);
  }
  const regProp = readOwnSafe(value, 'registry');
  if (
    !regProp.ok ||
    (regProp.has &&
      regProp.value !== undefined &&
      typeof regProp.value !== 'string')
  ) {
    throw new Error(`${LOCKFILE_NAME}.registry must be a string.`);
  }
  const packsProp = readOwnSafe(value, 'packs');
  if (
    !packsProp.ok ||
    (packsProp.has &&
      packsProp.value !== undefined &&
      (packsProp.value === null ||
        typeof packsProp.value !== 'object' ||
        isArraySafe(packsProp.value)))
  ) {
    throw new Error(`${LOCKFILE_NAME}.packs must be an object.`);
  }
  if (packsProp.value) {
    const packsProto = readOwnSafe(packsProp.value, '__proto__');
    if (!packsProto.ok || packsProto.has) {
      throw new Error(`${LOCKFILE_NAME}.packs must not contain __proto__.`);
    }
  }
  return value;
}

async function writeJsonTemp(filePath, value) {
  await mkdir(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.tmp-${process.pid}-${randomUUID()}`;
  try {
    await writeFile(tempPath, `${JSON.stringify(value, null, 2)}\n`, {
      mode: 0o644,
      flag: 'wx',
    });
    return tempPath;
  } catch (error) {
    await unlink(tempPath).catch(() => {});
    throw error;
  }
}
