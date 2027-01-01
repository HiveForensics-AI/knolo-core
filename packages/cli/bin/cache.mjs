import { createHash, randomUUID } from 'node:crypto';
import {
  link,
  lstat,
  mkdir,
  open,
  readdir,
  readFile,
  rmdir,
  stat,
  unlink,
} from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { cachePath, readLockfile } from './registry/lockfile.mjs';

// Offline pack cache: check, export, and import for the content-addressed
// cache that `knolo add` fills. Every action reads local files only. None of
// them contacts a registry, writes knolo.lock.json, or changes a mount config.

export const CACHE_CHECK_VERSION = 'knolo-cache-check-v1';
export const CACHE_EXPORT_VERSION = 'knolo-cache-export-v1';
export const CACHE_EXPORT_MANIFEST = 'manifest.json';

const MAX_IMAGE_BYTES = 512 * 1024 * 1024;
const MAX_BUNDLE_BYTES = MAX_IMAGE_BYTES;
const MAX_MANIFEST_BYTES = 8 * 1024 * 1024;
const SHA256_PATTERN = /^[a-f0-9]{64}$/;
const STATE_ROOT_PATTERN = /^sha256-[a-f0-9]{64}$/;
const PACK_NAME_PATTERN = /^[a-z0-9-]+\/[a-z0-9-]+$/;
const VERSION_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/;
const FATAL_UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });

// Licenses that allow redistribution without a separate agreement. A license
// string only shows what the publisher declared. It does not prove the
// content is public, so export also needs --confirm-redistribution.
export const REDISTRIBUTABLE_LICENSES = Object.freeze(
  new Set([
    'Apache-2.0',
    'BSD-2-Clause',
    'BSD-3-Clause',
    'CC-BY-4.0',
    'CC0-1.0',
    'ISC',
    'MIT',
  ])
);

export const CHECK_STATUSES = Object.freeze([
  'ready',
  'missing',
  'unreadable',
  'mismatched',
  'incompatible',
  'corrupt',
  'invalid',
]);

const USAGE = `Usage: knolo cache check [--lockfile <path>] [--json]
       knolo cache export --pack <publisher/slug> [--pack <publisher/slug> ...] --out <new-dir> --confirm-redistribution [--lockfile <path>]
       knolo cache import <bundle-dir> [--lockfile <path>] [--json]

check reads the lockfile pins and the local content-addressed cache. It reports a status for every pin and exits 1 unless all pins are ready. It does not contact a registry.
export copies only the packs you name into a new directory. Each image keeps its SHA-256 file name. The manifest lists pins, licenses, and file names. It has no local paths and no lockfile registry URL. Only packs with a redistribution license can be exported, and the caller must hold the rights to redistribute them. A license string alone does not prove content is public.
import reads a bundle made by export. The receiver lockfile must already pin every entry with the same version, sha256, stateRoot, and license. Import never edits the lockfile or a mount config, and it never replaces an existing cache file. It exits 1 and writes nothing when any check fails.
Only V5 Knowledge Images are supported. A V4 pack is reported as incompatible and is not exported or imported.`;

export async function runCacheCli(args, options = {}) {
  const action = args[0];
  const rest = args.slice(1);
  if (action === '--help' || action === '-h') {
    console.log(USAGE);
    return { ok: true, action: 'help' };
  }
  if (!action) throw usageError('cache requires check, export, or import.');
  if (!['check', 'export', 'import'].includes(action)) {
    throw usageError(`Unknown cache command ${action}.`);
  }
  const context = {
    core: requiredCore(options.core),
    cwd: options.cwd ?? process.cwd(),
    homeDir: options.homeDir ?? homedir(),
    print: options.print ?? console.log,
  };
  if (action === 'check') return checkCache(rest, context);
  if (action === 'export') return exportCache(rest, context);
  return importCache(rest, context);
}

async function checkCache(args, context) {
  const { positional, flags } = parseCacheArgs(args, {
    values: ['--lockfile'],
    booleans: ['--json'],
  });
  if (positional.length > 0)
    throw usageError('check takes no positional arguments.');
  const lockPath = resolveLockPath(flags.lockfile, context.cwd);
  const packs = lockPacks(await readLockfile(lockPath, { required: true }));

  const entries = [];
  for (const name of Object.keys(packs).sort()) {
    const { pin, error } = pinFromEntry(name, packs[name]);
    if (error) {
      entries.push({
        pack: name,
        version: null,
        sha256: null,
        stateRoot: null,
        status: 'invalid',
        detail: error,
      });
      continue;
    }
    const result = await inspectCachedPack(context.core, context.homeDir, pin);
    entries.push({
      pack: name,
      version: pin.version,
      sha256: pin.sha256,
      stateRoot: pin.stateRoot ?? null,
      status: result.status,
      detail: result.detail,
    });
  }

  const counts = Object.fromEntries(
    CHECK_STATUSES.map((status) => [status, 0])
  );
  for (const entry of entries) counts[entry.status] += 1;
  const ready = entries.every((entry) => entry.status === 'ready');
  const report = {
    version: CACHE_CHECK_VERSION,
    lockfile: path.basename(lockPath),
    ready,
    counts,
    entries,
  };
  if (flags.json) {
    context.print(JSON.stringify(report, null, 2));
  } else {
    context.print(`knolo cache check: ${report.lockfile}`);
    for (const entry of entries) {
      const label = `${entry.pack}${entry.version ? `@${entry.version}` : ''}`;
      const detail = entry.detail ? `  ${entry.detail}` : '';
      context.print(`${entry.status.padEnd(12)}${label}${detail}`);
    }
    context.print(`${counts.ready} of ${entries.length} pinned packs ready.`);
  }
  return { ...report, exitCode: ready ? 0 : 1 };
}

async function exportCache(args, context) {
  const { positional, flags } = parseCacheArgs(args, {
    repeatable: ['--pack'],
    values: ['--out', '--lockfile'],
    booleans: ['--confirm-redistribution'],
  });
  if (positional.length > 0)
    throw usageError('export takes no positional arguments.');
  if (!flags.pack?.length)
    throw usageError('export requires at least one --pack.');
  if (!flags.out) throw usageError('export requires --out <new-dir>.');
  if (!flags.confirmRedistribution) {
    throw new Error(
      'Export needs --confirm-redistribution. Pass it only when you hold the rights to redistribute every selected pack. Nothing was written.'
    );
  }
  const names = [...new Set(flags.pack.map(parsePackName))].sort();
  const lockPath = resolveLockPath(flags.lockfile, context.cwd);
  const packs = lockPacks(await readLockfile(lockPath, { required: true }));

  const records = [];
  const imagesByDigest = new Map();
  let bundleBytes = 0;
  for (const name of names) {
    if (!Object.hasOwn(packs, name)) {
      throw new Error(
        `Pack ${name} is not in ${path.basename(lockPath)}. Nothing was written.`
      );
    }
    const { pin, error } = pinFromEntry(name, packs[name]);
    if (error) throw new Error(`Pack ${name}: ${error} Nothing was written.`);
    if (pin.stateRoot === undefined) {
      throw new Error(
        `Pack ${name} has no stateRoot pin. Only V5 Knowledge Images can be exported. Nothing was written.`
      );
    }
    if (pin.license === undefined) {
      throw new Error(
        `Pack ${name} has no license in ${path.basename(lockPath)}. Nothing was written.`
      );
    }
    if (!REDISTRIBUTABLE_LICENSES.has(pin.license)) {
      throw new Error(
        `Pack ${name} license ${pin.license} is not on the redistribution allowlist. Nothing was written.`
      );
    }
    const previous = imagesByDigest.get(pin.sha256);
    const cached = previous
      ? { ...inspectImageBytes(context.core, previous, pin), bytes: previous }
      : await readCachedImage(context.core, context.homeDir, pin);
    if (cached.status !== 'ready') {
      throw new Error(
        `Pack ${name} cache entry is ${cached.status}${cached.detail ? `: ${cached.detail}` : ''}. Nothing was written.`
      );
    }
    if (!previous) {
      bundleBytes += cached.bytes.byteLength;
      assertBundleSize(bundleBytes);
      imagesByDigest.set(pin.sha256, cached.bytes);
    }
    records.push({
      pack: name,
      version: pin.version,
      sha256: pin.sha256,
      stateRoot: pin.stateRoot,
      license: pin.license,
      file: imageFileName(pin.sha256),
      sizeBytes: cached.bytes.byteLength,
      bytes: cached.bytes,
    });
  }

  const manifest = {
    version: CACHE_EXPORT_VERSION,
    entries: records.map(
      ({ pack, version, sha256, stateRoot, license, file, sizeBytes }) => ({
        pack,
        version,
        sha256,
        stateRoot,
        license,
        file,
        sizeBytes,
      })
    ),
  };
  const serialized = `${JSON.stringify(manifest, null, 2)}\n`;
  if (Buffer.byteLength(serialized) > MAX_MANIFEST_BYTES) {
    throw new Error(
      'Bundle manifest exceeds 8 MiB. Export fewer packs. Nothing was written.'
    );
  }

  const outDir = path.resolve(context.cwd, flags.out);
  if (await pathExists(outDir)) {
    throw new Error(
      `Export target already exists: ${flags.out}. Export writes only to a new directory. Nothing was written.`
    );
  }
  await mkdir(path.dirname(outDir), { recursive: true });
  await mkdir(outDir).catch((error) => {
    throw new Error(
      `Could not create export directory ${flags.out}: ${errorCode(error)}. Nothing was written.`
    );
  });

  // Every image and the manifest are written to temp files first. Each temp
  // file is linked to its final name only after all of them are complete, and
  // the manifest is linked last. A reader therefore never sees a manifest that
  // points at a partial image. link fails with EEXIST rather than replacing
  // a file, the same publication rule receipt export uses.
  const images = new Map();
  for (const record of records) {
    if (!images.has(record.sha256)) images.set(record.sha256, record.bytes);
  }
  const staged = [...images].map(([sha256, bytes]) => ({
    target: path.join(outDir, imageFileName(sha256)),
    bytes,
  }));
  staged.push({
    target: path.join(outDir, CACHE_EXPORT_MANIFEST),
    bytes: Buffer.from(serialized, 'utf8'),
  });
  for (const item of staged) {
    item.tempPath = `${item.target}.${process.pid}.${randomUUID()}.next`;
  }
  const published = [];
  const ownedTemps = [];
  try {
    for (const item of staged) {
      await writeOwnedTemp(item.tempPath, item.bytes, ownedTemps);
    }
    for (const item of staged) {
      await link(item.tempPath, item.target);
      published.push(item.target);
    }
  } catch (error) {
    await removeFiles([...published, ...ownedTemps]);
    // rmdir removes only an empty directory. Files another process wrote into
    // it are left alone.
    await rmdir(outDir).catch(() => {});
    throw new Error(
      `${publishErrorMessage(error, flags.out)} Nothing was written.`
    );
  }
  await removeFiles(ownedTemps);

  context.print(
    JSON.stringify({
      ok: true,
      action: 'export',
      out: outDir,
      manifest: CACHE_EXPORT_MANIFEST,
      packs: records.map((record) => `${record.pack}@${record.version}`),
      files: new Set(records.map((record) => record.sha256)).size,
    })
  );
  return { ok: true, action: 'export', out: outDir };
}

async function importCache(args, context) {
  const { positional, flags } = parseCacheArgs(args, {
    values: ['--lockfile'],
    booleans: ['--json'],
  });
  if (positional.length !== 1) {
    throw usageError('import requires exactly one <bundle-dir>.');
  }
  const bundleDir = path.resolve(context.cwd, positional[0]);
  await assertDirectory(bundleDir, positional[0]);
  const manifest = parseManifest(
    await readManifest(path.join(bundleDir, CACHE_EXPORT_MANIFEST))
  );

  const lockPath = resolveLockPath(flags.lockfile, context.cwd);
  const lockName = path.basename(lockPath);
  const packs = lockPacks(await readLockfile(lockPath, { required: true }));
  const pinMismatches = [];
  for (const entry of manifest) {
    if (!Object.hasOwn(packs, entry.pack)) {
      pinMismatches.push(`${entry.pack} is not pinned in ${lockName}`);
      continue;
    }
    const { pin, error } = pinFromEntry(entry.pack, packs[entry.pack]);
    if (error) {
      pinMismatches.push(
        `${entry.pack} has an invalid pin in ${lockName}: ${error}`
      );
      continue;
    }
    for (const field of ['version', 'sha256', 'stateRoot', 'license']) {
      if (pin[field] !== entry[field]) {
        pinMismatches.push(
          `${entry.pack} ${field} is ${pin[field] ?? 'absent'} in ${lockName} but ${entry[field]} in the bundle`
        );
      }
    }
  }
  if (pinMismatches.length > 0) {
    throw new Error(
      `Receiver lockfile does not match the bundle: ${pinMismatches.join('; ')}. The lockfile was not changed. Nothing was written.`
    );
  }

  const listed = new Set([
    CACHE_EXPORT_MANIFEST,
    ...manifest.map((entry) => entry.file),
  ]);
  const present = await readdir(bundleDir);
  for (const name of present) {
    if (!listed.has(name)) {
      throw new Error(
        `Bundle contains ${name}, which the manifest does not list. Nothing was written.`
      );
    }
  }
  const distinctEntries = new Map(
    manifest.map((entry) => [entry.sha256, entry])
  );
  assertBundleSize(
    [...distinctEntries.values()].reduce(
      (size, entry) => size + entry.sizeBytes,
      0
    )
  );
  const images = new Map();
  for (const entry of distinctEntries.values()) {
    images.set(entry.sha256, await readBundleImage(bundleDir, entry));
  }
  for (const entry of manifest) {
    const result = inspectImageBytes(context.core, images.get(entry.sha256), {
      version: entry.version,
      sha256: entry.sha256,
      stateRoot: entry.stateRoot,
      license: entry.license,
    });
    if (result.status !== 'ready') {
      throw new Error(
        `Bundle entry ${entry.pack}@${entry.version} is ${result.status}${result.detail ? `: ${result.detail}` : ''}. Nothing was written.`
      );
    }
  }

  // Plan the writes before touching the cache. An existing file is kept only
  // when its bytes match. A different file is a conflict, and import never
  // replaces it.
  const statusByDigest = new Map();
  const toWrite = [];
  for (const [sha256, bytes] of images) {
    const target = cachePath(context.homeDir, sha256);
    const existing = await readRegularFile(target, { followSymlinks: false });
    if (existing.status === 'missing') {
      toWrite.push({ sha256, target, bytes });
      statusByDigest.set(sha256, 'imported');
    } else if (existing.bytes && digest(existing.bytes) === sha256) {
      statusByDigest.set(sha256, 'present');
    } else {
      throw new Error(
        `Cache file ${imageFileName(sha256)} already exists with different content${existing.detail ? ` (${existing.detail})` : ''}. Import does not replace files. Move or remove that cache file, then run import again. Nothing was written.`
      );
    }
  }

  const created = [];
  try {
    for (const item of toWrite) {
      await mkdir(path.dirname(item.target), { recursive: true });
      const staged = `${item.target}.tmp-${process.pid}-${randomUUID()}`;
      const ownedTemps = [];
      try {
        await writeOwnedTemp(staged, item.bytes, ownedTemps);
        // link fails when the target exists, so a file created by another
        // process after the check above is never replaced.
        await link(staged, item.target);
        created.push(item.target);
      } catch (error) {
        if (error?.code !== 'EEXIST') throw error;
        const raced = await readRegularFile(item.target, {
          followSymlinks: false,
        });
        if (!raced.bytes || digest(raced.bytes) !== item.sha256) {
          throw new Error(
            `Cache file ${imageFileName(item.sha256)} appeared during import with different content. Import does not replace files.`
          );
        }
        statusByDigest.set(item.sha256, 'present');
      } finally {
        await removeFiles(ownedTemps);
      }
    }
  } catch (error) {
    for (const file of created) await unlink(file).catch(() => {});
    throw new Error(
      `${messageOf(error)} Files created by this import were removed. Nothing else was written.`
    );
  }

  const report = {
    ok: true,
    action: 'import',
    lockfile: lockName,
    lockfileChanged: false,
    entries: manifest.map((entry) => ({
      pack: entry.pack,
      version: entry.version,
      sha256: entry.sha256,
      status: statusByDigest.get(entry.sha256),
    })),
  };
  if (flags.json) {
    context.print(JSON.stringify(report, null, 2));
  } else {
    for (const entry of report.entries) {
      context.print(
        `${entry.status.padEnd(10)}${entry.pack}@${entry.version} ${entry.sha256}`
      );
    }
    context.print(`lockfile ${lockName} unchanged.`);
  }
  return report;
}

// Read-only check of one cache entry against its pin. Export and import use
// the same rules, so a file that passes here is the file they copy.
async function inspectCachedPack(core, homeDir, pin) {
  const read = await readCachedImage(core, homeDir, pin);
  return { status: read.status, detail: read.detail ?? null };
}

async function readCachedImage(core, homeDir, pin) {
  const target = cachePath(homeDir, pin.sha256);
  const read = await readRegularFile(target, { followSymlinks: true });
  if (!read.bytes) {
    const detail =
      read.status === 'missing'
        ? `cache file ${imageFileName(pin.sha256)} is not in the local cache`
        : read.detail;
    return { status: read.status, detail, bytes: null };
  }
  const result = inspectImageBytes(core, read.bytes, pin);
  return { ...result, bytes: read.bytes };
}

export function inspectImageBytes(core, bytes, pin) {
  const actual = digest(bytes);
  if (actual !== pin.sha256) {
    return {
      status: 'mismatched',
      detail: `bytes sha256 ${actual} do not match the pin`,
    };
  }
  if (!core.isKnowledgeImageV5(bytes)) {
    const buffer = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength
    );
    if (core.isPackV4?.(buffer)) {
      return {
        status: 'incompatible',
        detail:
          'V4 packs are not supported by knolo cache; only V5 Knowledge Images are',
      };
    }
    return { status: 'incompatible', detail: 'not a V5 Knowledge Image' };
  }
  let verification;
  try {
    verification = core.verifyKnowledgeImageV5(bytes);
  } catch (error) {
    return {
      status: 'corrupt',
      detail: `V5 verification failed: ${messageOf(error)}`,
    };
  }
  if (pin.stateRoot === undefined) {
    return {
      status: 'incompatible',
      detail: 'lock entry has no stateRoot pin',
    };
  }
  if (verification.stateRoot !== pin.stateRoot) {
    return {
      status: 'mismatched',
      detail: `stateRoot ${verification.stateRoot} does not match the pin ${pin.stateRoot}`,
    };
  }
  return { status: 'ready', detail: null, stateRoot: verification.stateRoot };
}

// Returns { bytes } for a readable regular file, or { status, detail } when
// the file is absent or cannot be read. Error messages carry only error codes
// so that no local absolute path is printed.
async function readRegularFile(filePath, { followSymlinks }) {
  let info;
  try {
    info = followSymlinks ? await stat(filePath) : await lstat(filePath);
  } catch (error) {
    if (error?.code === 'ENOENT') return { status: 'missing', detail: null };
    return {
      status: 'unreadable',
      detail: `cannot read cache file (${errorCode(error)})`,
    };
  }
  if (!info.isFile()) {
    return { status: 'unreadable', detail: 'cache path is not a regular file' };
  }
  if (info.size > MAX_IMAGE_BYTES) {
    return { status: 'unreadable', detail: 'file is larger than 512 MB' };
  }
  try {
    return { bytes: new Uint8Array(await readFile(filePath)) };
  } catch (error) {
    return {
      status: 'unreadable',
      detail: `cannot read cache file (${errorCode(error)})`,
    };
  }
}

async function readBundleImage(bundleDir, entry) {
  const filePath = path.join(bundleDir, entry.file);
  let info;
  try {
    info = await lstat(filePath);
  } catch (error) {
    if (error?.code === 'ENOENT') {
      throw new Error(`Bundle is missing ${entry.file}. Nothing was written.`);
    }
    throw new Error(
      `Could not read ${entry.file} (${errorCode(error)}). Nothing was written.`
    );
  }
  if (!info.isFile()) {
    throw new Error(
      `Bundle entry ${entry.file} is not a regular file. Nothing was written.`
    );
  }
  if (info.size !== entry.sizeBytes) {
    throw new Error(
      `Bundle file ${entry.file} is ${info.size} bytes but the manifest lists ${entry.sizeBytes}. Nothing was written.`
    );
  }
  return new Uint8Array(await readFile(filePath));
}

async function readManifest(manifestPath) {
  let info;
  try {
    info = await lstat(manifestPath);
  } catch (error) {
    if (error?.code === 'ENOENT') {
      throw new Error(
        `Bundle has no ${CACHE_EXPORT_MANIFEST}. Nothing was written.`
      );
    }
    throw error;
  }
  if (!info.isFile() || info.size > MAX_MANIFEST_BYTES) {
    throw new Error(
      `${CACHE_EXPORT_MANIFEST} must be a regular file no larger than 8 MB. Nothing was written.`
    );
  }
  let text;
  try {
    text = FATAL_UTF8_DECODER.decode(await readFile(manifestPath));
  } catch {
    throw new Error(
      `${CACHE_EXPORT_MANIFEST} is not valid UTF-8. Nothing was written.`
    );
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(
      `${CACHE_EXPORT_MANIFEST} is not valid JSON. Nothing was written.`
    );
  }
}

// Validates the manifest and returns its entries. Unknown keys fail, so a
// bundle cannot smuggle extra fields such as paths or credentials past import.
export function parseManifest(value) {
  if (!isPlainObject(value)) {
    throw new Error(
      `${CACHE_EXPORT_MANIFEST} must be a JSON object. Nothing was written.`
    );
  }
  assertKeys(value, ['version', 'entries'], CACHE_EXPORT_MANIFEST);
  if (value.version !== CACHE_EXPORT_VERSION) {
    throw new Error(
      `Unsupported manifest version ${JSON.stringify(value.version)}; expected ${CACHE_EXPORT_VERSION}. Nothing was written.`
    );
  }
  if (!Array.isArray(value.entries) || value.entries.length === 0) {
    throw new Error(
      `${CACHE_EXPORT_MANIFEST} must list at least one entry. Nothing was written.`
    );
  }
  const seen = new Set();
  const byDigest = new Map();
  return value.entries.map((raw) => {
    if (!isPlainObject(raw))
      throw new Error('Manifest entry must be an object. Nothing was written.');
    assertKeys(
      raw,
      [
        'pack',
        'version',
        'sha256',
        'stateRoot',
        'license',
        'file',
        'sizeBytes',
      ],
      'Manifest entry'
    );
    if (typeof raw.pack !== 'string' || !PACK_NAME_PATTERN.test(raw.pack)) {
      throw new Error(
        `Manifest pack name is invalid: ${JSON.stringify(raw.pack)}. Nothing was written.`
      );
    }
    if (seen.has(raw.pack)) {
      throw new Error(
        `Manifest lists ${raw.pack} more than once. Nothing was written.`
      );
    }
    seen.add(raw.pack);
    if (typeof raw.version !== 'string' || !VERSION_PATTERN.test(raw.version)) {
      throw new Error(
        `Manifest version for ${raw.pack} is invalid. Nothing was written.`
      );
    }
    if (typeof raw.sha256 !== 'string' || !SHA256_PATTERN.test(raw.sha256)) {
      throw new Error(
        `Manifest sha256 for ${raw.pack} is invalid. Nothing was written.`
      );
    }
    if (
      typeof raw.stateRoot !== 'string' ||
      !STATE_ROOT_PATTERN.test(raw.stateRoot)
    ) {
      throw new Error(
        `Manifest stateRoot for ${raw.pack} is invalid. Nothing was written.`
      );
    }
    if (
      typeof raw.license !== 'string' ||
      !REDISTRIBUTABLE_LICENSES.has(raw.license)
    ) {
      throw new Error(
        `Manifest license for ${raw.pack} is not on the redistribution allowlist. Nothing was written.`
      );
    }
    if (raw.file !== imageFileName(raw.sha256)) {
      throw new Error(
        `Manifest file for ${raw.pack} must be ${imageFileName(raw.sha256)}. Nothing was written.`
      );
    }
    if (
      !Number.isSafeInteger(raw.sizeBytes) ||
      raw.sizeBytes <= 0 ||
      raw.sizeBytes > MAX_IMAGE_BYTES
    ) {
      throw new Error(
        `Manifest sizeBytes for ${raw.pack} is invalid. Nothing was written.`
      );
    }
    const shared = byDigest.get(raw.sha256);
    if (
      shared &&
      (shared.sizeBytes !== raw.sizeBytes || shared.stateRoot !== raw.stateRoot)
    ) {
      throw new Error(
        `Manifest entries that share ${imageFileName(raw.sha256)} disagree on size or stateRoot. Nothing was written.`
      );
    }
    byDigest.set(raw.sha256, raw);
    return {
      pack: raw.pack,
      version: raw.version,
      sha256: raw.sha256,
      stateRoot: raw.stateRoot,
      license: raw.license,
      file: raw.file,
      sizeBytes: raw.sizeBytes,
    };
  });
}

// Returns { pin } or { error }. A pin holds only the fields that cache
// commands compare. Other lockfile fields are ignored.
function pinFromEntry(name, entry) {
  if (!PACK_NAME_PATTERN.test(name)) {
    return { error: 'lockfile key must be publisher/slug' };
  }
  if (!isPlainObject(entry))
    return { error: 'lockfile entry must be an object' };
  if (
    typeof entry.version !== 'string' ||
    !VERSION_PATTERN.test(entry.version)
  ) {
    return { error: 'version is missing or invalid' };
  }
  if (typeof entry.sha256 !== 'string' || !SHA256_PATTERN.test(entry.sha256)) {
    return { error: 'sha256 must be 64 lowercase hex characters' };
  }
  if (
    entry.stateRoot !== undefined &&
    (typeof entry.stateRoot !== 'string' ||
      !STATE_ROOT_PATTERN.test(entry.stateRoot))
  ) {
    return { error: 'stateRoot must look like sha256-<64 hex>' };
  }
  if (entry.license !== undefined && typeof entry.license !== 'string') {
    return { error: 'license must be a string' };
  }
  return {
    pin: {
      version: entry.version,
      sha256: entry.sha256,
      stateRoot: entry.stateRoot,
      license: entry.license,
    },
  };
}

function lockPacks(lock) {
  return lock.packs &&
    typeof lock.packs === 'object' &&
    !Array.isArray(lock.packs)
    ? lock.packs
    : {};
}

function parsePackName(value) {
  if (
    typeof value !== 'string' ||
    value.includes('@') ||
    !PACK_NAME_PATTERN.test(value)
  ) {
    throw usageError(
      `Invalid --pack ${JSON.stringify(value)}. Use publisher/slug without a version; the version comes from the lockfile.`
    );
  }
  return value;
}

function resolveLockPath(value, cwd) {
  return path.resolve(cwd, value ?? 'knolo.lock.json');
}

async function assertDirectory(dir, label) {
  let info;
  try {
    info = await stat(dir);
  } catch (error) {
    if (error?.code === 'ENOENT') {
      throw new Error(
        `Bundle directory was not found: ${label}. Nothing was written.`
      );
    }
    throw error;
  }
  if (!info.isDirectory()) {
    throw new Error(
      `Bundle path is not a directory: ${label}. Nothing was written.`
    );
  }
}

async function pathExists(filePath) {
  try {
    await lstat(filePath);
    return true;
  } catch (error) {
    if (error?.code === 'ENOENT') return false;
    throw error;
  }
}

function parseCacheArgs(args, { repeatable = [], values = [], booleans = [] }) {
  const flags = {};
  const positional = [];
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (booleans.includes(arg)) {
      flags[camel(arg)] = true;
      continue;
    }
    if (repeatable.includes(arg) || values.includes(arg)) {
      const value = args[index + 1];
      if (value === undefined || value.startsWith('--')) {
        throw usageError(`${arg} requires a value.`);
      }
      index += 1;
      if (repeatable.includes(arg)) {
        flags[camel(arg)] = [...(flags[camel(arg)] ?? []), value];
      } else {
        if (flags[camel(arg)] !== undefined) {
          throw usageError(`${arg} was given more than once.`);
        }
        flags[camel(arg)] = value;
      }
      continue;
    }
    if (arg.startsWith('-')) throw usageError(`Unknown option ${arg}.`);
    positional.push(arg);
  }
  return { positional, flags };
}

function usageError(message) {
  const error = new Error(`${message}\n\n${USAGE}`);
  error.exitCode = 2;
  return error;
}

function requiredCore(core) {
  if (
    typeof core?.isKnowledgeImageV5 !== 'function' ||
    typeof core?.verifyKnowledgeImageV5 !== 'function'
  ) {
    throw new Error('Could not load @knolo/core for the V5 cache check.');
  }
  return core;
}

function imageFileName(sha256) {
  return `${sha256}.knolo`;
}

function digest(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function camel(flag) {
  return flag
    .slice(2)
    .replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function assertKeys(value, allowed, label) {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) {
      throw new Error(
        `${label} has unknown field ${key}. Nothing was written.`
      );
    }
  }
  for (const key of allowed) {
    if (!Object.hasOwn(value, key)) {
      throw new Error(`${label} is missing ${key}. Nothing was written.`);
    }
  }
}

function errorCode(error) {
  return typeof error?.code === 'string' ? error.code : 'error';
}

function assertBundleSize(bytes) {
  if (bytes > MAX_BUNDLE_BYTES) {
    throw new Error(
      'Distinct bundle images exceed 512 MiB. Split the handoff into smaller bundles. Nothing was written.'
    );
  }
}

async function writeOwnedTemp(filePath, bytes, ownedTemps) {
  const handle = await open(filePath, 'wx', 0o644);
  ownedTemps.push(filePath);
  try {
    await handle.writeFile(bytes);
  } finally {
    await handle.close();
  }
}

async function removeFiles(filePaths) {
  for (const filePath of filePaths) {
    await unlink(filePath).catch(() => {});
  }
}

function publishErrorMessage(error, out) {
  if (error?.code === 'EEXIST') {
    return `A file appeared in ${out} during export. Export does not replace files.`;
  }
  if (
    error?.syscall === 'link' &&
    ['EPERM', 'EACCES', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS'].includes(error.code)
  ) {
    return `Cannot publish into ${out} (${error.code}). Choose a directory that permits hard links.`;
  }
  return messageOf(error);
}

function messageOf(error) {
  return error instanceof Error ? error.message : String(error);
}
