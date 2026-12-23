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

export const LOCKFILE_NAME = 'knolo.lock.json';

export function lockfilePath(cwd = process.cwd()) {
  return path.resolve(cwd, LOCKFILE_NAME);
}

const SHA256_HEX_PATTERN = /^[0-9a-f]{64}$/;
const MAX_LOCKFILE_BYTES = 16 * 1024 * 1024;
const LOCKFILE_CHUNK_BYTES = 65536;
const RESERVED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const FATAL_UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });

function isArraySafe(value) {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function isNonArrayObjectSafe(value) {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    Object.getPrototypeOf(value);
    return true;
  } catch {
    return false;
  }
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

export async function validateLockfileUpdate({
  cwd = process.cwd(),
  registry,
  manifest,
  force = false,
} = {}) {
  let manifestName;
  let manifestVersion;
  let manifestSha256;
  let manifestStateRoot;
  let manifestLicense;
  let hasStateRoot = false;
  let hasLicense = false;
  let validManifest = false;
  try {
    if (isNonArrayObjectSafe(manifest)) {
      const hasName = Object.hasOwn(manifest, 'name');
      const hasVersion = Object.hasOwn(manifest, 'version');
      const hasSha = Object.hasOwn(manifest, 'sha256');
      manifestName = hasName ? manifest.name : undefined;
      manifestVersion = hasVersion ? manifest.version : undefined;
      manifestSha256 = hasSha ? manifest.sha256 : undefined;
      hasStateRoot = Object.hasOwn(manifest, 'stateRoot');
      manifestStateRoot = hasStateRoot ? manifest.stateRoot : undefined;
      hasLicense = Object.hasOwn(manifest, 'license');
      manifestLicense = hasLicense ? manifest.license : undefined;
      validManifest =
        hasName &&
        typeof manifestName === 'string' &&
        Boolean(manifestName.trim()) &&
        !RESERVED_KEYS.has(manifestName) &&
        hasVersion &&
        typeof manifestVersion === 'string' &&
        hasSha &&
        typeof manifestSha256 === 'string';
    }
  } catch {
    validManifest = false;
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
  const existing = Object.hasOwn(packs, manifestName)
    ? packs[manifestName]
    : undefined;
  const existingSha256 =
    isNonArrayObjectSafe(existing) && Object.hasOwn(existing, 'sha256')
      ? existing.sha256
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
  return { targetPath, current, entry, packs };
}

export async function upsertLockfile({
  cwd = process.cwd(),
  registry,
  manifest,
  force = false,
} = {}) {
  const staged = await stageLockfileUpdate({ cwd, registry, manifest, force });
  try {
    await rename(staged.tempPath, staged.path);
  } finally {
    await unlink(staged.tempPath).catch(() => {});
  }
  return { path: staged.path, entry: staged.entry };
}

export async function stageLockfileUpdate({
  cwd = process.cwd(),
  registry,
  manifest,
  force = false,
} = {}) {
  const { targetPath, entry, packs } = await validateLockfileUpdate({
    cwd,
    registry,
    manifest,
    force,
  });
  const next = {
    registry,
    packs: { ...packs, [manifest.name]: entry },
  };
  const tempPath = await writeJsonTemp(targetPath, next);
  return { path: targetPath, tempPath, entry };
}

export async function readLockfile(filePath, options = {}) {
  const required = Boolean(
    options && typeof options === 'object' && Object.hasOwn(options, 'required')
      ? options.required
      : false
  );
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
    const scratch = Buffer.alloc(LOCKFILE_CHUNK_BYTES);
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
      chunks.push(Buffer.from(scratch.subarray(0, bytesRead)));
    }
    bytes = Buffer.concat(chunks, total);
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
  if (Object.hasOwn(value, '__proto__')) {
    throw new Error(`${LOCKFILE_NAME} must not contain __proto__.`);
  }
  if (
    Object.hasOwn(value, 'registry') &&
    value.registry !== undefined &&
    typeof value.registry !== 'string'
  ) {
    throw new Error(`${LOCKFILE_NAME}.registry must be a string.`);
  }
  if (
    Object.hasOwn(value, 'packs') &&
    value.packs !== undefined &&
    (value.packs === null ||
      typeof value.packs !== 'object' ||
      isArraySafe(value.packs))
  ) {
    throw new Error(`${LOCKFILE_NAME}.packs must be an object.`);
  }
  if (value.packs && Object.hasOwn(value.packs, '__proto__')) {
    throw new Error(`${LOCKFILE_NAME}.packs must not contain __proto__.`);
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
