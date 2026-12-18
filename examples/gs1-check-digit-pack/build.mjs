// Rebuild the GS1 check digit pack and export the shareable image.
// Usage: node examples/gs1-check-digit-pack/build.mjs [--out <dir> | --out=<dir>]
// Adapted from examples/windows-node-ci-pack/build.mjs.
//
// Trust model: exportDir and its parent directories must reside in a trusted
// local location with stable parents (Node.js fs does not expose openat/renameat).
// Within that model, this script rejects pre-existing symlinks and non-regular
// files, isolates build sources in a private 0700 staging directory, verifies
// staged file identities before promotion, and rolls back promoted files if a
// subsequent rename fails.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
  chmodSync,
  closeSync,
  constants as fsConstants,
  fstatSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  realpathSync,
  renameSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const boxBin = path.join(repo, 'packages/box/bin/knolo-box.mjs');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');

export const MAX_PINS_BYTES = 64 * 1024;
export const MAX_SKILL_FILE_BYTES = 1024 * 1024;
const HEX_SHA256_PATTERN = /^[0-9a-f]{64}$/;
const STATE_ROOT_PATTERN = /^sha256-[0-9a-f]{64}$/;
const VALID_SKIPPED_REASONS = new Set([
  'missing-root',
  'too-large',
  'unreadable-image',
]);

function isValidIsoUtcTimestamp(value) {
  const m =
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?Z$/.exec(
      value
    );
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const second = Number(m[6]);
  const ms = m[7] ? Number(m[7].padEnd(3, '0')) : 0;
  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return false;
  }
  const dt = new Date(Date.UTC(year, month - 1, day, hour, minute, second, ms));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day &&
    dt.getUTCHours() === hour &&
    dt.getUTCMinutes() === minute &&
    dt.getUTCSeconds() === second &&
    dt.getUTCMilliseconds() === ms
  );
}

const ISO_UTC_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/;

export const EXPECTED_SKILL_FILES = [
  'common-check-digit-mistakes/SKILL.md',
  'gs1-check-digit-algorithm/SKILL.md',
  'gtin-lengths-and-padding/SKILL.md',
  'sscc-18/SKILL.md',
];

export function parseOutDir(argv, baseDir = here) {
  let outDir = null;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--out') {
      if (outDir !== null) {
        throw new Error('Duplicate --out option.');
      }
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) {
        throw new Error('Missing directory path after --out.');
      }
      outDir = path.resolve(value);
      i += 1;
    } else if (arg.startsWith('--out=')) {
      if (outDir !== null) {
        throw new Error('Duplicate --out option.');
      }
      const value = arg.slice('--out='.length);
      if (!value) {
        throw new Error('Missing directory path after --out=.');
      }
      outDir = path.resolve(value);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return outDir ?? path.join(baseDir, 'verification');
}

function lstatOrNull(targetPath) {
  try {
    return lstatSync(targetPath);
  } catch (error) {
    if (error && error.code === 'ENOENT') return null;
    throw error;
  }
}

function isAllowedSystemSymlink(prefix) {
  if (process.platform !== 'darwin') return false;
  if (prefix !== '/tmp' && prefix !== '/var' && prefix !== '/etc') {
    return false;
  }
  try {
    return realpathSync(prefix) === `/private${prefix}`;
  } catch {
    return false;
  }
}

function sameFileIdentity(a, b) {
  if (!a || !b) return false;
  return a.dev === b.dev && a.ino === b.ino;
}

function assertNotSymlinkPath(targetPath) {
  const st = lstatOrNull(targetPath);
  if (st && st.isSymbolicLink()) {
    throw new Error(`Refusing to write through symbolic link: ${targetPath}`);
  }
  return st;
}

function assertSafeDestFile(destPath) {
  const st = assertNotSymlinkPath(destPath);
  if (st && !st.isFile()) {
    throw new Error(`Export destination is not a regular file: ${destPath}`);
  }
  return st;
}

export function ensureSafeExportDir(dirPath) {
  const resolved = path.resolve(dirPath);
  const parsed = path.parse(resolved);
  const rel = resolved.slice(parsed.root.length);
  const parts = rel.split(path.sep).filter(Boolean);

  let current = parsed.root;
  for (const part of parts) {
    current = path.join(current, part);
    const st = lstatOrNull(current);
    if (st !== null) {
      if (st.isSymbolicLink() && !isAllowedSystemSymlink(current)) {
        throw new Error(
          `Refusing to export through symlinked directory: ${current}`
        );
      }
      if (!st.isSymbolicLink() && !st.isDirectory()) {
        throw new Error(`Export destination is not a directory: ${current}`);
      }
    } else {
      mkdirSync(current);
      const created = lstatSync(current);
      if (created.isSymbolicLink() || !created.isDirectory()) {
        throw new Error(`Refusing to export into unsafe directory: ${current}`);
      }
    }
  }

  // Report any unexpected residual .v5 images or .gs1-stage-* directories without deleting user files.
  const entries = readdirSync(resolved);
  const unexpectedImages = entries.filter(
    (name) => name.endsWith('.v5') && name !== 'skills.v5'
  );
  if (unexpectedImages.length > 0) {
    throw new Error(
      `Unexpected residual image(s) in ${resolved}: ${unexpectedImages.join(', ')}`
    );
  }
  const residualStages = entries.filter((name) =>
    name.startsWith('.gs1-stage-')
  );
  if (residualStages.length > 0) {
    throw new Error(
      `Unexpected residual staging directory(ies) in ${resolved}: ${residualStages.join(', ')}`
    );
  }

  const finalStat = lstatSync(resolved);
  if (finalStat.isSymbolicLink() || !finalStat.isDirectory()) {
    throw new Error(`Refusing to export into unsafe directory: ${resolved}`);
  }
  return finalStat;
}

export function readRegularFileBoundedNoFollowOrNull(
  targetPath,
  maxBytes = MAX_PINS_BYTES
) {
  const st = assertSafeDestFile(targetPath);
  if (!st) return null;
  if (process.platform !== 'win32' && fsConstants.O_NOFOLLOW === undefined) {
    throw new Error(
      'Platform does not support O_NOFOLLOW for safe file reads.'
    );
  }
  const flags =
    fsConstants.O_RDONLY |
    (fsConstants.O_NOFOLLOW ?? 0) |
    (fsConstants.O_NONBLOCK ?? 0);
  let fd;
  try {
    fd = openSync(targetPath, flags);
  } catch (error) {
    if (error && error.code === 'ENOENT') return null;
    if (error && error.code === 'ELOOP') {
      throw new Error(`Refusing to read symbolic link: ${targetPath}`);
    }
    throw error;
  }
  try {
    const fdStat = fstatSync(fd);
    if (!fdStat.isFile()) {
      throw new Error(`Refusing to read non-regular file: ${targetPath}`);
    }
    if (fdStat.size > maxBytes) {
      throw new Error(
        `Refusing to read oversized file (>${maxBytes} bytes): ${targetPath}`
      );
    }
    const chunks = [];
    const buf = Buffer.allocUnsafe(8192);
    let total = 0;
    while (true) {
      const n = readSync(fd, buf, 0, buf.length, null);
      if (n === 0) break;
      total += n;
      if (total > maxBytes) {
        throw new Error(
          `Refusing to read oversized file (>${maxBytes} bytes): ${targetPath}`
        );
      }
      chunks.push(Buffer.from(buf.subarray(0, n)));
    }
    return Buffer.concat(chunks, total);
  } finally {
    closeSync(fd);
  }
}

export function writeTempFileExclusive(
  dirPath,
  prefix,
  data,
  writeFn = writeFileSync
) {
  const token = randomBytes(12).toString('hex');
  const tmpName = `.${prefix}.${process.pid}.${token}.tmp`;
  const tmpPath = path.join(dirPath, tmpName);
  const flags =
    fsConstants.O_WRONLY |
    fsConstants.O_CREAT |
    fsConstants.O_EXCL |
    (fsConstants.O_NOFOLLOW ?? 0);
  // If openSync itself fails (e.g. EEXIST/ELOOP), we did not create tmpPath
  // and must not unlink it.
  const fd = openSync(tmpPath, flags, 0o644);
  let closed = false;
  try {
    writeFn(fd, data);
    const stat = fstatSync(fd);
    closeSync(fd);
    closed = true;
    return { tmpPath, stat };
  } catch (error) {
    if (!closed) {
      try {
        closeSync(fd);
      } catch {
        // Ignore secondary close error during cleanup.
      }
    }
    try {
      unlinkSync(tmpPath);
    } catch {
      // Best-effort cleanup of the temp file this call exclusively created.
    }
    throw error;
  }
}

function isPlainObject(value) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function canonicalizeJsonValue(value) {
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeJsonValue(item));
  }
  if (isPlainObject(value)) {
    const out = {};
    for (const key of Object.keys(value).sort()) {
      out[key] = canonicalizeJsonValue(value[key]);
    }
    return out;
  }
  return value;
}

export function validateAndCanonicalizePins(raw) {
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isPlainObject(parsed)) return null;
  const topKeys = Object.keys(parsed).sort();
  if (
    topKeys.length !== 3 ||
    topKeys[0] !== 'scopes' ||
    topKeys[1] !== 'skipped' ||
    topKeys[2] !== 'version'
  ) {
    return null;
  }
  if (parsed.version !== 1) return null;
  if (
    !Array.isArray(parsed.skipped) ||
    !parsed.skipped.every(
      (entry) =>
        isPlainObject(entry) &&
        Object.keys(entry).length === 2 &&
        typeof entry.path === 'string' &&
        entry.path.length > 0 &&
        typeof entry.reason === 'string' &&
        VALID_SKIPPED_REASONS.has(entry.reason)
    )
  ) {
    return null;
  }
  if (!isPlainObject(parsed.scopes)) return null;
  const scopeKeys = Object.keys(parsed.scopes);
  if (scopeKeys.length !== 1 || scopeKeys[0] !== 'skills') return null;

  const skillPin = parsed.scopes.skills;
  if (!isPlainObject(skillPin)) return null;
  const pinKeys = Object.keys(skillPin).sort();
  if (
    pinKeys.length !== 4 ||
    pinKeys[0] !== 'builtAt' ||
    pinKeys[1] !== 'sha256' ||
    pinKeys[2] !== 'sourceDigest' ||
    pinKeys[3] !== 'stateRoot'
  ) {
    return null;
  }
  for (const key of pinKeys) {
    if (typeof skillPin[key] !== 'string' || skillPin[key].length === 0) {
      return null;
    }
  }
  if (
    !HEX_SHA256_PATTERN.test(skillPin.sha256) ||
    !HEX_SHA256_PATTERN.test(skillPin.sourceDigest) ||
    !STATE_ROOT_PATTERN.test(skillPin.stateRoot)
  ) {
    return null;
  }
  if (
    !ISO_UTC_PATTERN.test(skillPin.builtAt) ||
    !isValidIsoUtcTimestamp(skillPin.builtAt)
  ) {
    return null;
  }

  // Strip ONLY the validated scopes.skills.builtAt field for key-order-independent comparison.
  const withoutBuiltAt = {
    version: parsed.version,
    scopes: {
      skills: {
        sha256: skillPin.sha256,
        sourceDigest: skillPin.sourceDigest,
        stateRoot: skillPin.stateRoot,
      },
    },
    skipped: parsed.skipped,
  };
  return {
    parsed,
    builtAt: skillPin.builtAt,
    canonicalWithoutBuiltAt: JSON.stringify(
      canonicalizeJsonValue(withoutBuiltAt)
    ),
  };
}

export function stageVerifiedSkills(packRoot, destSkillsDir) {
  const realPackRoot = realpathSync(packRoot);
  const skillsRoot = path.join(packRoot, 'skills');
  const rootStat = lstatOrNull(skillsRoot);
  if (!rootStat) {
    throw new Error(`Missing skills directory: ${skillsRoot}`);
  }
  if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) {
    throw new Error(
      `Refusing symlinked or non-directory skills root: ${skillsRoot}`
    );
  }
  const realSkillsRoot = realpathSync(skillsRoot);
  if (path.relative(realPackRoot, realSkillsRoot) !== 'skills') {
    throw new Error(
      `Skills root resolves outside pack directory: ${skillsRoot}`
    );
  }

  // Walk skillsRoot strictly without following symlinks and verify exact file set.
  const discoveredFiles = [];
  function walk(relDir) {
    const absDir = relDir ? path.join(skillsRoot, relDir) : skillsRoot;
    const entries = readdirSync(absDir).sort();
    for (const entry of entries) {
      const relPath = relDir ? `${relDir}/${entry}` : entry;
      const absPath = path.join(skillsRoot, relPath);
      const st = lstatSync(absPath);
      if (st.isSymbolicLink()) {
        throw new Error(`Refusing symbolic link inside skills/: ${absPath}`);
      }
      if (st.isDirectory()) {
        walk(relPath);
      } else if (st.isFile()) {
        discoveredFiles.push(relPath);
      } else {
        throw new Error(
          `Refusing non-regular entry inside skills/: ${absPath}`
        );
      }
    }
  }
  walk('');

  const expectedSorted = [...EXPECTED_SKILL_FILES].sort();
  if (
    discoveredFiles.length !== expectedSorted.length ||
    discoveredFiles.some((f, i) => f !== expectedSorted[i])
  ) {
    throw new Error(
      `Unexpected skills/ file set: found [${discoveredFiles.join(', ')}], expected [${expectedSorted.join(', ')}]`
    );
  }

  mkdirSync(destSkillsDir, { recursive: true, mode: 0o700 });
  for (const relFile of expectedSorted) {
    const srcPath = path.join(skillsRoot, relFile);
    const realSrc = realpathSync(srcPath);
    const relFromRealSkills = path.relative(realSkillsRoot, realSrc);
    if (
      relFromRealSkills.startsWith('..') ||
      path.isAbsolute(relFromRealSkills) ||
      relFromRealSkills.split(path.sep).join('/') !== relFile
    ) {
      throw new Error(`Skill source resolves outside skills root: ${srcPath}`);
    }
    const content = readRegularFileBoundedNoFollowOrNull(
      srcPath,
      MAX_SKILL_FILE_BYTES
    );
    if (content === null) {
      throw new Error(`Missing expected skill source: ${srcPath}`);
    }
    const dstPath = path.join(destSkillsDir, relFile);
    mkdirSync(path.dirname(dstPath), { recursive: true, mode: 0o700 });
    writeFileSync(dstPath, content, { mode: 0o600 });
  }
}

export function promoteWithRollback(
  exportDir,
  exportDirStat,
  planned,
  renameFn = renameSync,
  rollbackRenameFn = renameSync,
  rollbackUnlinkFn = unlinkSync
) {
  // Stage temp files and backups inside a private 0700 directory on the same
  // filesystem as exportDir so another unprivileged actor cannot swap staged
  // temp files before promotion.
  const stageDir = mkdtempSync(path.join(exportDir, '.gs1-stage-'));
  if (process.platform !== 'win32') {
    chmodSync(stageDir, 0o700);
  }
  const backupDir = path.join(stageDir, 'backups');
  mkdirSync(backupDir, { mode: 0o700 });

  const stagedItems = [];
  const promotedItems = [];
  let preserveStageDir = false;
  try {
    // 1. Snapshot existing destinations into private backups so any partial
    // promotion failure can roll back cleanly to the previous generation.
    for (const item of planned) {
      assertSafeDestFile(item.dest);
      const existingBytes = readRegularFileBoundedNoFollowOrNull(
        item.dest,
        16 * 1024 * 1024
      );
      let backupPath = null;
      if (existingBytes !== null) {
        const backup = writeTempFileExclusive(
          backupDir,
          `bak-${item.name}`,
          existingBytes
        );
        backupPath = backup.tmpPath;
      }
      const staged = writeTempFileExclusive(stageDir, item.name, item.data);
      stagedItems.push({
        name: item.name,
        dest: item.dest,
        tmpPath: staged.tmpPath,
        tmpStat: staged.stat,
        existed: existingBytes !== null,
        backupPath,
      });
    }

    // 2. Re-verify exportDir identity, staged temp identities, and destination safety.
    const currentDirStat = lstatSync(exportDir);
    if (
      currentDirStat.isSymbolicLink() ||
      !currentDirStat.isDirectory() ||
      !sameFileIdentity(currentDirStat, exportDirStat)
    ) {
      throw new Error(
        `Export directory identity changed during build: ${exportDir}`
      );
    }
    for (const item of stagedItems) {
      const currentTmpStat = lstatSync(item.tmpPath);
      if (
        currentTmpStat.isSymbolicLink() ||
        !currentTmpStat.isFile() ||
        !sameFileIdentity(currentTmpStat, item.tmpStat)
      ) {
        throw new Error(
          `Staged temporary file changed before promotion: ${item.name}`
        );
      }
      assertSafeDestFile(item.dest);
    }

    // 3. Promote all artifacts; on any failure, best-effort roll back previously
    // promoted files. If any restoration fails, preserve unrestored backups and
    // throw an AggregateError reporting the recovery backup location.
    try {
      for (const item of stagedItems) {
        renameFn(item.tmpPath, item.dest);
        promotedItems.push(item);
      }
    } catch (promoteError) {
      const rollbackErrors = [];
      for (let i = promotedItems.length - 1; i >= 0; i -= 1) {
        const item = promotedItems[i];
        try {
          if (item.existed && item.backupPath) {
            rollbackRenameFn(item.backupPath, item.dest);
          } else {
            rollbackUnlinkFn(item.dest);
          }
        } catch (rollbackError) {
          rollbackErrors.push(rollbackError);
        }
      }
      if (rollbackErrors.length > 0) {
        preserveStageDir = true;
        throw new AggregateError(
          [promoteError, ...rollbackErrors],
          `Promotion failed and rollback was incomplete; unrestored backups preserved in ${backupDir}`
        );
      }
      throw promoteError;
    }
  } finally {
    if (!preserveStageDir) {
      rmSync(stageDir, { recursive: true, force: true });
    }
  }
}

export function runBuild(argv = process.argv.slice(2), packRoot = here) {
  const exportDir = parseOutDir(argv, packRoot);

  // Resolve the temporary parent to an absolute path so child processes running
  // with cwd=repo always see the same directory even when KNOLO_PACK_PUBLISHER
  // is relative or build.mjs is launched from outside the repository root.
  const publisherParent = path.resolve(
    process.env.KNOLO_PACK_PUBLISHER || os.tmpdir()
  );
  mkdirSync(publisherParent, { recursive: true });
  const publisher = mkdtempSync(
    path.join(publisherParent, 'knolo-pack-publisher-gs1-check-digit-')
  );
  if (process.platform !== 'win32') {
    chmodSync(publisher, 0o700);
  }
  const configPath = path.join(publisher, 'box.config.json');
  const managed = path.join(publisher, 'managed-skills');
  const stageExportDir = path.join(publisher, 'export-stage');
  const stagedSkills = path.join(publisher, 'skills');

  // Pass a minimal, controlled environment to child processes so ambient
  // KNOLO_BOX_* variables (such as KNOLO_BOX_FILES) cannot pull unrelated local
  // sources into the exported pack.
  function controlledEnv(extra = {}) {
    const allowed = {};
    for (const key of [
      'PATH',
      'Path',
      'PATHEXT',
      'SystemRoot',
      'ComSpec',
      'LANG',
      'LC_ALL',
      'TZ',
    ]) {
      if (process.env[key] !== undefined) {
        allowed[key] = process.env[key];
      }
    }
    return {
      ...allowed,
      HOME: publisher,
      USERPROFILE: publisher,
      TMPDIR: publisher,
      TEMP: publisher,
      TMP: publisher,
      ...extra,
    };
  }

  function run(bin, args, env = {}) {
    const result = spawnSync(process.execPath, [bin, ...args], {
      cwd: repo,
      encoding: 'utf8',
      env: controlledEnv(env),
    });
    process.stdout.write(result.stdout || '');
    process.stderr.write(result.stderr || '');
    if (result.status !== 0) {
      throw new Error(
        `${path.basename(bin)} ${args[0]} exited ${result.status}`
      );
    }
    return result.stdout;
  }

  try {
    mkdirSync(managed, { recursive: true, mode: 0o700 });
    mkdirSync(stageExportDir, { recursive: true, mode: 0o700 });
    stageVerifiedSkills(packRoot, stagedSkills);

    run(boxBin, [
      'init',
      '--config',
      configPath,
      '--skills',
      stagedSkills,
      '--managed-skills',
      managed,
      '--agent',
      'publisher',
      '--force',
    ]);
    run(boxBin, ['build', '--config', configPath]);
    run(boxBin, ['status', '--config', configPath]);
    run(cliBin, ['verify', path.join(publisher, '.knolo/box/skills.v5')]);
    run(boxBin, [
      'export',
      '--config',
      configPath,
      '--out',
      stageExportDir,
      '--scope',
      'skills',
      '--license',
      'Apache-2.0',
    ]);

    // Validate staged artifacts before touching exportDir.
    const stagedFiles = readdirSync(stageExportDir).sort();
    const stagedV5 = stagedFiles.filter((name) => name.endsWith('.v5'));
    if (stagedV5.length !== 1 || stagedV5[0] !== 'skills.v5') {
      throw new Error(
        `Expected only skills.v5 in staged export, found: ${stagedV5.join(', ')}`
      );
    }
    const stagedReportPath = path.join(stageExportDir, 'export-report.json');
    const report = JSON.parse(readFileSync(stagedReportPath, 'utf8'));
    const reportScopes = (report.images ?? []).map((img) => img.scope);
    if (reportScopes.length !== 1 || reportScopes[0] !== 'skills') {
      throw new Error(
        `Expected only scope "skills" in export-report.json, found: ${reportScopes.join(', ')}`
      );
    }

    const newPinsPath = path.join(publisher, '.knolo/box/pins.json');
    const newPinsRaw = readFileSync(newPinsPath, 'utf8');
    const newPinsValidated = validateAndCanonicalizePins(newPinsRaw);
    if (!newPinsValidated) {
      throw new Error('Generated pins.json failed schema validation.');
    }

    // Record a report-relative path (relative to export-report.json in exportDir)
    // so the report resolves accurately for both verification/ and custom --out dirs.
    for (const image of report.images ?? []) {
      if (image.path) image.path = `${image.scope}.v5`;
    }
    const normalizedReport = `${JSON.stringify(report, null, 2)}\n`;
    const stagedImageBytes = readFileSync(
      path.join(stageExportDir, 'skills.v5')
    );

    const exportDirStat = ensureSafeExportDir(exportDir);

    const destImagePath = path.join(exportDir, 'skills.v5');
    const destPinsPath = path.join(exportDir, 'pins.json');
    const destReportPath = path.join(exportDir, 'export-report.json');

    // Verify ALL destination targets before writing or promoting any artifact.
    assertSafeDestFile(destImagePath);
    assertSafeDestFile(destReportPath);
    const existingPinsBuf = readRegularFileBoundedNoFollowOrNull(
      destPinsPath,
      MAX_PINS_BYTES
    );
    const existingPinsRaw =
      existingPinsBuf !== null ? existingPinsBuf.toString('utf8') : null;

    let pinsDataToPromote = newPinsRaw;
    if (existingPinsRaw !== null) {
      const existingValidated = validateAndCanonicalizePins(existingPinsRaw);
      if (
        existingValidated &&
        existingValidated.canonicalWithoutBuiltAt ===
          newPinsValidated.canonicalWithoutBuiltAt
      ) {
        // Preserve the existing validated builtAt timestamp when all other pin
        // fields match, while still promoting pins.json in the batch so any
        // post-read tampering is overwritten with the validated document.
        const preserved = {
          ...newPinsValidated.parsed,
          scopes: {
            skills: {
              ...newPinsValidated.parsed.scopes.skills,
              builtAt: existingValidated.builtAt,
            },
          },
        };
        pinsDataToPromote = `${JSON.stringify(preserved, null, 2)}\n`;
      }
    }

    const planned = [
      { name: 'skills.v5', dest: destImagePath, data: stagedImageBytes },
      { name: 'pins.json', dest: destPinsPath, data: pinsDataToPromote },
      {
        name: 'export-report.json',
        dest: destReportPath,
        data: normalizedReport,
      },
    ];

    promoteWithRollback(exportDir, exportDirStat, planned);
    console.log(`\nExported: ${destImagePath}`);
  } finally {
    // Remove only the directory this run created.
    rmSync(publisher, { recursive: true, force: true });
  }
}

function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return (
      realpathSync(process.argv[1]) ===
      realpathSync(fileURLToPath(import.meta.url))
    );
  } catch {
    return false;
  }
}

if (isMainModule()) {
  runBuild();
}
