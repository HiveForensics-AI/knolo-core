import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parsePackName } from './specs.mjs';

export const LOCKFILE_NAME = 'knolo.lock.json';

export function lockfilePath(cwd = process.cwd()) {
  return path.resolve(cwd, LOCKFILE_NAME);
}

const SHA256_HEX_PATTERN = /^[0-9a-f]{64}$/;
const FATAL_UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });

export function cachePath(homeDir, sha256) {
  if (typeof sha256 !== 'string' || !SHA256_HEX_PATTERN.test(sha256)) {
    throw new Error('Invalid sha256 digest for cache path.');
  }
  return path.join(homeDir, '.knolo', 'cache', 'sha256', `${sha256}.knolo`);
}

function pinFields(pin, label) {
  if (
    typeof pin?.version !== 'string' ||
    !pin.version.trim() ||
    typeof pin.sha256 !== 'string' ||
    !SHA256_HEX_PATTERN.test(pin.sha256) ||
    (pin.stateRoot !== undefined &&
      (typeof pin.stateRoot !== 'string' ||
        !/^sha256-[0-9a-f]{64}$/.test(pin.stateRoot)))
  ) {
    throw new Error(`Invalid pin in ${LOCKFILE_NAME} for ${label}.`);
  }
  const { version, sha256, stateRoot } = pin;
  return { version, sha256, ...(stateRoot !== undefined ? { stateRoot } : {}) };
}

export function pinHistory(entry, name) {
  if (!Object.hasOwn(entry, 'history')) return [];
  if (!Array.isArray(entry.history)) {
    throw new Error(`${LOCKFILE_NAME}: ${name} history must be an array.`);
  }
  return entry.history.map((item, index) => {
    const label = `${name} history[${index}]`;
    const pin = pinFields(item, label);
    const { replacedAt } = item;
    if (
      typeof replacedAt !== 'string' ||
      !Number.isFinite(Date.parse(replacedAt))
    ) {
      throw new Error(`Invalid replacedAt in ${LOCKFILE_NAME} for ${label}.`);
    }
    return { ...pin, replacedAt };
  });
}

export async function runLockHistory(args) {
  const [action, filter] = args;
  if (action !== 'history' || args.length > 2) {
    throw new Error('Usage: knolo lock history [publisher/slug]');
  }
  const name = filter === undefined ? undefined : parsePackName(filter).name;
  const { packs = {} } = await readLockfile(lockfilePath(), { required: true });
  if (name && !Object.hasOwn(packs, name)) {
    throw new Error(`Pack ${name} is not in ${LOCKFILE_NAME}.`);
  }
  const names = name ? [name] : Object.keys(packs).sort();
  const report = Object.fromEntries(
    names.map((key) => [
      key,
      {
        current: pinFields(packs[key], key),
        history: pinHistory(packs[key], key),
      },
    ])
  );
  console.log(JSON.stringify(report, null, 2));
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

  const history = existing ? pinHistory(existing, manifest.name) : [];
  if (
    existing &&
    (existing.sha256 !== manifest.sha256 ||
      existing.version !== manifest.version)
  ) {
    history.push({
      ...pinFields(existing, manifest.name),
      replacedAt: new Date().toISOString(),
    });
  }
  const entry = {
    ...pinFields(manifest, manifest.name),
    ...(manifest.license !== undefined ? { license: manifest.license } : {}),
    ...(history.length ? { history } : {}),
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
  const updated = { ...packs, [manifest.name]: entry };
  const next = {
    registry,
    packs: Object.fromEntries(
      Object.keys(updated)
        .sort()
        .map((name) => [name, updated[name]])
    ),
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
    bytes = await readFile(filePath);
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
