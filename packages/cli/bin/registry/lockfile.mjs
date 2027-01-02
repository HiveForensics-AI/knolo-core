import { randomUUID } from 'node:crypto';
import { constants as fsConstants } from 'node:fs';
import { mkdir, open, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const LOCKFILE_NAME = 'knolo.lock.json';

export function lockfilePath(cwd = process.cwd()) {
  return path.resolve(cwd, LOCKFILE_NAME);
}

const SHA256_HEX_PATTERN = /^[0-9a-f]{64}$/;
const FATAL_UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });
const MAX_LOCKFILE_BYTES = 4 * 1024 * 1024;
const OPEN_NONBLOCK_RDONLY = fsConstants.O_RDONLY | (fsConstants.O_NONBLOCK ?? 0);

async function readBoundedLockfileBytes(filePath) {
  const handle = await open(filePath, OPEN_NONBLOCK_RDONLY);
  try {
    const info = await handle.stat();
    if (!info.isFile()) throw new Error(`${LOCKFILE_NAME} must be a regular file.`);
    if (info.size > MAX_LOCKFILE_BYTES) throw new Error(`${LOCKFILE_NAME} exceeds size limit.`);
    const chunks = [];
    let total = 0;
    for (;;) {
      const want = Math.min(65_536, MAX_LOCKFILE_BYTES - total + 1);
      const buf = Buffer.allocUnsafe(want);
      const { bytesRead } = await handle.read(buf, 0, want, null);
      if (bytesRead === 0) break;
      total += bytesRead;
      if (total > MAX_LOCKFILE_BYTES) throw new Error(`${LOCKFILE_NAME} exceeds size limit.`);
      chunks.push(buf.subarray(0, bytesRead));
    }
    return new Uint8Array(Buffer.concat(chunks, total));
  } finally {
    await handle.close().catch(() => {});
  }
}

export function cachePath(homeDir, sha256) {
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
  const targetPath = lockfilePath(cwd);
  const current = await readLockfile(targetPath);
  if (current.registry && current.registry !== registry && !force) {
    throw new Error(
      `Lockfile registry is ${current.registry}; refusing to mix registries without --force.`
    );
  }

  const packs =
    current.packs &&
    typeof current.packs === 'object' &&
    !Array.isArray(current.packs)
      ? current.packs
      : {};
  const existing = Object.hasOwn(packs, manifest.name)
    ? packs[manifest.name]
    : undefined;
  if (existing?.sha256 && existing.sha256 !== manifest.sha256 && !force) {
    throw new Error(
      `Lockfile already pins ${manifest.name} to a different digest; use --force to replace it.`
    );
  }

  const entry = {
    version: manifest.version,
    sha256: manifest.sha256,
    ...(manifest.stateRoot !== undefined
      ? { stateRoot: manifest.stateRoot }
      : {}),
    ...(manifest.license !== undefined ? { license: manifest.license } : {}),
  };
  const previousHistory = Array.isArray(existing?.history) ? existing.history : [];
  const pinChanged =
    existing &&
    (existing.sha256 !== manifest.sha256 ||
      String(existing.version) !== String(manifest.version));
  if (pinChanged) {
    entry.history = [
      ...previousHistory,
      {
        version: existing.version,
        sha256: existing.sha256,
        ...(typeof existing.stateRoot === 'string'
          ? { stateRoot: existing.stateRoot }
          : {}),
        replacedAt: new Date().toISOString(),
      },
    ];
  } else if (previousHistory.length) {
    entry.history = previousHistory;
  }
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
  let bytes;
  try {
    bytes = await readBoundedLockfileBytes(filePath);
  } catch (error) {
    if (error?.code === 'ENOENT') {
      if (required) throw new Error(`${LOCKFILE_NAME} is missing.`);
      return { packs: {} };
    }
    throw error;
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
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${LOCKFILE_NAME} must be a JSON object.`);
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
      Array.isArray(value.packs))
  ) {
    throw new Error(`${LOCKFILE_NAME}.packs must be an object.`);
  }
  return value;
}

async function writeJsonTemp(filePath, value) {
  await mkdir(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.tmp-${process.pid}-${randomUUID()}`;
  try {
    await writeFile(tempPath, `${JSON.stringify(value, null, 2)}\n`, {
      mode: 0o644,
    });
    return tempPath;
  } catch (error) {
    await unlink(tempPath).catch(() => {});
    throw error;
  }
}
