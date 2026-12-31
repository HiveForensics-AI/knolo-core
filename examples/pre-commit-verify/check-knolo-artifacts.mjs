#!/usr/bin/env node
// Cross-platform pre-commit verifier for committed Knolo packs, V5 images, and
// portable receipt bundles. Runs pinned `knolo` subcommands without a shell,
// enforces repo-root path containment, refuses symlinks, and fails closed.
//
// Integrity verification checks artifacts against declared evidence. It does
// not mean a claim is true or proven.
//
// Usage:
//   node examples/pre-commit-verify/check-knolo-artifacts.mjs \
//     [--config knolo-precommit.json] [--root .] [--staged] \
//     [--cli /path/to/knolo.mjs] [--json]

import { spawnSync } from 'node:child_process';
import {
  closeSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';

const ALLOWED_CONFIG_KEYS = new Set(['packs', 'images', 'receiptBundles']);
const MAX_CONFIG_BYTES = 128 * 1024;
const UTF8_FATAL = new TextDecoder('utf-8', { fatal: true });

function parseArgs(argv) {
  const opts = {
    config: 'knolo-precommit.json',
    root: process.cwd(),
    staged: false,
    cli: null,
    json: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--staged') {
      opts.staged = true;
    } else if (arg === '--json') {
      opts.json = true;
    } else if (arg === '--config' || arg === '--root' || arg === '--cli') {
      const value = argv[++i];
      if (!value || value.startsWith('--')) {
        throw new Error(`${arg} requires a value.`);
      }
      opts[arg.slice(2)] = value;
    } else if (arg === '--help' || arg === '-h') {
      return { help: true };
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  return { help: false, opts };
}

function usage() {
  console.log(`Usage:
  node check-knolo-artifacts.mjs [--config <file>] [--root <dir>] [--staged] [--cli <knolo.mjs>] [--json]

Checks declared V4 packs, V5 images, and portable receipt bundles before commit.
Verification checks integrity against declared evidence, not truth.`);
}

function resolveNormalizedRelativePath(rootDir, rawPath, label) {
  if (typeof rawPath !== 'string' || rawPath.trim() === '' || rawPath.includes('\0')) {
    throw new Error(`${label} must be a non-empty relative path.`);
  }
  if (path.isAbsolute(rawPath)) {
    throw new Error(`${label} must be relative to the repository root: ${rawPath}`);
  }
  const normalizedRoot = path.resolve(rootDir);
  const resolved = path.resolve(normalizedRoot, rawPath);
  const rel = path.relative(normalizedRoot, resolved);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`${label} escapes the repository root: ${rawPath}`);
  }
  return {
    normalizedRoot,
    resolved,
    relative: rel.split(path.sep).join('/'),
  };
}

function resolveContainedPath(rootDir, rawPath, label) {
  const { normalizedRoot, resolved, relative } = resolveNormalizedRelativePath(
    rootDir,
    rawPath,
    label
  );
  // Walk each existing prefix so symlinked parent directories cannot escape root.
  const segments = relative.split('/');
  let current = normalizedRoot;
  for (const segment of segments) {
    current = path.join(current, segment);
    const stat = lstatSync(current);
    if (stat.isSymbolicLink()) {
      throw new Error(`${label} must not traverse a symlink: ${rawPath}`);
    }
  }
  const targetStat = lstatSync(resolved);
  if (!targetStat.isFile()) {
    throw new Error(`${label} must be a regular file: ${rawPath}`);
  }
  return { absolute: resolved, relative };
}

function exportStagedBlob(rootDir, stagedContext, rawPath, label) {
  const { relative } = resolveNormalizedRelativePath(rootDir, rawPath, label);
  const indexProc = spawnSync(
    'git',
    ['--literal-pathspecs', 'ls-files', '--stage', '-z', '--', relative],
    { cwd: rootDir, encoding: 'utf8', shell: false }
  );
  if (indexProc.error) throw indexProc.error;
  if (indexProc.status !== 0) {
    throw new Error(
      `git ls-files --stage failed for ${label}: ${(indexProc.stderr || indexProc.stdout || 'unknown error').trim()}`
    );
  }
  const records = (indexProc.stdout || '').split('\0').filter((entry) => entry.length > 0);
  if (records.length === 0) {
    throw new Error(`${label} is not present in the git index: ${rawPath}`);
  }
  if (records.length > 1) {
    throw new Error(`${label} is unmerged or ambiguous in the git index: ${rawPath}`);
  }
  const tabIndex = records[0].indexOf('\t');
  if (tabIndex === -1) {
    throw new Error(`Unexpected git ls-files output for ${label}: ${rawPath}`);
  }
  const meta = records[0].slice(0, tabIndex).trim().split(/\s+/);
  const recordedPath = records[0].slice(tabIndex + 1).replaceAll('\\', '/');
  if (meta.length !== 3 || recordedPath !== relative) {
    throw new Error(`Unexpected git index entry for ${label}: ${rawPath}`);
  }
  const [mode, oid, stage] = meta;
  if (stage !== '0') {
    throw new Error(`${label} is unmerged in the git index: ${rawPath}`);
  }
  if (mode === '120000') {
    throw new Error(`${label} must not be a symlink in the git index: ${rawPath}`);
  }
  if (mode !== '100644' && mode !== '100755') {
    throw new Error(`${label} must be a regular file in the git index (mode ${mode}): ${rawPath}`);
  }
  if (!/^[0-9a-f]{40,64}$/i.test(oid)) {
    throw new Error(`Invalid git object id for ${label}: ${rawPath}`);
  }

  const slotDir = path.join(stagedContext.dir, String(stagedContext.next));
  stagedContext.next += 1;
  mkdirSync(slotDir, { mode: 0o700 });
  const dest = path.join(slotDir, path.basename(relative));
  const fd = openSync(dest, 'wx', 0o600);
  let catProc;
  try {
    catProc = spawnSync('git', ['cat-file', 'blob', oid], {
      cwd: rootDir,
      stdio: ['ignore', fd, 'pipe'],
      shell: false,
    });
  } finally {
    closeSync(fd);
  }
  if (catProc.error) throw catProc.error;
  if (catProc.status !== 0) {
    const stderrText = catProc.stderr ? catProc.stderr.toString('utf8').trim() : 'unknown error';
    throw new Error(`git cat-file failed for ${label}: ${stderrText}`);
  }
  return { absolute: dest, relative };
}

function resolveArtifactFile(rootDir, rawPath, label, stagedContext) {
  return stagedContext
    ? exportStagedBlob(rootDir, stagedContext, rawPath, label)
    : resolveContainedPath(rootDir, rawPath, label);
}

function readConfig(rootDir, configArg) {
  const resolvedConfig = path.isAbsolute(configArg)
    ? path.resolve(configArg)
    : path.resolve(rootDir, configArg);
  const stat = lstatSync(resolvedConfig);
  if (stat.isSymbolicLink() || !stat.isFile()) {
    throw new Error(`Config must be a regular non-symlink file: ${configArg}`);
  }
  if (stat.size > MAX_CONFIG_BYTES) {
    throw new Error(`Config exceeds ${MAX_CONFIG_BYTES} bytes: ${configArg}`);
  }
  const rawBytes = readFileSync(resolvedConfig);
  let parsed;
  try {
    parsed = JSON.parse(UTF8_FATAL.decode(rawBytes));
  } catch (error) {
    throw new Error(
      `Config is not valid UTF-8 JSON (${error instanceof Error ? error.message : String(error)}).`
    );
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Config must be a JSON object.');
  }
  for (const key of Object.keys(parsed)) {
    if (!ALLOWED_CONFIG_KEYS.has(key)) {
      throw new Error(`Unknown config key: ${key}`);
    }
  }
  const packs = parseStringArray(parsed.packs, 'packs');
  const images = parseStringArray(parsed.images, 'images');
  const receiptBundles = parseReceiptBundles(parsed.receiptBundles);
  if (packs.length === 0 && images.length === 0 && receiptBundles.length === 0) {
    throw new Error('Config must declare at least one pack, image, or receiptBundle.');
  }
  return { packs, images, receiptBundles };
}

function parseStringArray(value, label) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    throw new Error(`${label} must be an array of repository-relative paths.`);
  }
  const seen = new Set();
  return value.map((item, idx) => {
    if (typeof item !== 'string' || item.trim() === '') {
      throw new Error(`${label}[${idx}] must be a non-empty string.`);
    }
    const normalized = item.replaceAll('\\', '/').replace(/^\.\//, '');
    if (seen.has(normalized)) {
      throw new Error(`${label} contains duplicate entry: ${normalized}`);
    }
    seen.add(normalized);
    return normalized;
  });
}

function parseReceiptBundles(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    throw new Error('receiptBundles must be an array of { bundle, pack } objects.');
  }
  const seen = new Set();
  return value.map((entry, idx) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error(`receiptBundles[${idx}] must be an object.`);
    }
    for (const key of Object.keys(entry)) {
      if (key !== 'bundle' && key !== 'pack') {
        throw new Error(`receiptBundles[${idx}] has unknown key: ${key}`);
      }
    }
    if (
      !Object.prototype.hasOwnProperty.call(entry, 'bundle') ||
      !Object.prototype.hasOwnProperty.call(entry, 'pack') ||
      typeof entry.bundle !== 'string' ||
      typeof entry.pack !== 'string' ||
      entry.bundle.trim() === '' ||
      entry.pack.trim() === ''
    ) {
      throw new Error(
        `receiptBundles[${idx}] requires non-empty string bundle and pack fields.`
      );
    }
    const bundle = entry.bundle.replaceAll('\\', '/').replace(/^\.\//, '');
    const pack = entry.pack.replaceAll('\\', '/').replace(/^\.\//, '');
    const key = `${bundle}=${pack}`;
    if (seen.has(key)) {
      throw new Error(`receiptBundles contains duplicate entry: ${key}`);
    }
    seen.add(key);
    return { bundle, pack };
  });
}

function readStagedFiles(rootDir) {
  const proc = spawnSync(
    'git',
    ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z'],
    { cwd: rootDir, encoding: 'utf8' }
  );
  if (proc.status !== 0) {
    throw new Error(
      `git diff --cached failed: ${(proc.stderr || proc.stdout || 'unknown error').trim()}`
    );
  }
  return new Set(
    (proc.stdout || '')
      .split('\0')
      .filter((entry) => entry.length > 0)
      .map((entry) => entry.replaceAll('\\', '/'))
  );
}

function runKnolo(cliPath, args, cwd) {
  const isScript = cliPath && (cliPath.endsWith('.mjs') || cliPath.endsWith('.js'));
  const bin = cliPath ? (isScript ? process.execPath : cliPath) : 'knolo';
  const finalArgs = isScript ? [cliPath, ...args] : args;
  return spawnSync(bin, finalArgs, {
    cwd,
    encoding: 'utf8',
    shell: false,
  });
}

function parseJsonObject(stdout, label) {
  try {
    const parsed = JSON.parse(stdout);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('expected JSON object');
    }
    return parsed;
  } catch {
    throw new Error(`${label} did not return a JSON object.`);
  }
}

function clip(text) {
  return String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);
}

function verifyPack(rootDir, cliPath, entry, stagedContext) {
  try {
    const file = resolveArtifactFile(rootDir, entry, `pack ${entry}`, stagedContext);
    const res = runKnolo(cliPath, ['verify', file.absolute], rootDir);
    if (res.error) throw res.error;
    if ((res.status ?? 1) !== 0) {
      return {
        artifact: file.relative,
        check: 'pack verify',
        status: 'fail',
        detail: clip(res.stderr || res.stdout || `exit ${res.status}`),
      };
    }
    const json = parseJsonObject(res.stdout, 'knolo verify');
    if (json.verified !== true) {
      return {
        artifact: file.relative,
        check: 'pack verify',
        status: 'fail',
        detail: 'verified is not true',
      };
    }
    return {
      artifact: file.relative,
      check: 'pack verify',
      status: 'pass',
      root: typeof json.stateRoot === 'string' ? json.stateRoot : '',
      detail: '',
    };
  } catch (error) {
    return {
      artifact: entry,
      check: 'pack verify',
      status: 'fail',
      detail: clip(error instanceof Error ? error.message : String(error)),
    };
  }
}

function verifyImage(rootDir, cliPath, entry, stagedContext) {
  try {
    const file = resolveArtifactFile(rootDir, entry, `image ${entry}`, stagedContext);
    const res = runKnolo(cliPath, ['v5', 'health', file.absolute], rootDir);
    if (res.error) throw res.error;
    if ((res.status ?? 1) !== 0) {
      return {
        artifact: file.relative,
        check: 'v5 health',
        status: 'fail',
        detail: clip(res.stderr || res.stdout || `exit ${res.status}`),
      };
    }
    const json = parseJsonObject(res.stdout, 'knolo v5 health');
    if (json.healthy !== true) {
      return {
        artifact: file.relative,
        check: 'v5 health',
        status: 'fail',
        detail: 'healthy is not true',
      };
    }
    return {
      artifact: file.relative,
      check: 'v5 health',
      status: 'pass',
      root: typeof json.stateRoot === 'string' ? json.stateRoot : '',
      detail: '',
    };
  } catch (error) {
    return {
      artifact: entry,
      check: 'v5 health',
      status: 'fail',
      detail: clip(error instanceof Error ? error.message : String(error)),
    };
  }
}

function verifyReceiptBundle(rootDir, cliPath, pair, stagedContext) {
  const label = `${pair.bundle} = ${pair.pack}`;
  try {
    const bundle = resolveArtifactFile(
      rootDir,
      pair.bundle,
      `receiptBundle ${pair.bundle}`,
      stagedContext
    );
    const pack = resolveArtifactFile(
      rootDir,
      pair.pack,
      `receiptBundle pack ${pair.pack}`,
      stagedContext
    );
    const res = runKnolo(
      cliPath,
      ['receipt', 'verify', bundle.absolute, '--pack', pack.absolute],
      rootDir
    );
    if (res.error) throw res.error;
    if ((res.status ?? 1) !== 0) {
      return {
        artifact: label,
        check: 'receipt verify',
        status: 'fail',
        detail: clip(res.stderr || res.stdout || `exit ${res.status}`),
      };
    }
    const json = parseJsonObject(res.stdout, 'knolo receipt verify');
    if (json.ok !== true) {
      return {
        artifact: label,
        check: 'receipt verify',
        status: 'fail',
        detail: clip(json.message || 'receipt verify did not report ok: true'),
      };
    }
    return {
      artifact: label,
      check: 'receipt verify',
      status: 'pass',
      root: typeof json.stateRoot === 'string' ? json.stateRoot : '',
      detail: '',
    };
  } catch (error) {
    return {
      artifact: label,
      check: 'receipt verify',
      status: 'fail',
      detail: clip(error instanceof Error ? error.message : String(error)),
    };
  }
}

function main() {
  const parsedArgs = parseArgs(process.argv.slice(2));
  if (parsedArgs.help) {
    usage();
    return 0;
  }
  const { opts } = parsedArgs;
  const rootDir = path.resolve(opts.root);
  const cliPath = opts.cli ? path.resolve(opts.cli) : null;
  const config = readConfig(rootDir, opts.config);
  const staged = opts.staged ? readStagedFiles(rootDir) : null;

  const packs = staged
    ? config.packs.filter((entry) => staged.has(entry))
    : config.packs;
  const images = staged
    ? config.images.filter((entry) => staged.has(entry))
    : config.images;
  const receiptBundles = staged
    ? config.receiptBundles.filter(
        (pair) => staged.has(pair.bundle) || staged.has(pair.pack)
      )
    : config.receiptBundles;

  const results = [];
  const hasArtifacts =
    packs.length > 0 || images.length > 0 || receiptBundles.length > 0;
  const stagedContext =
    opts.staged && hasArtifacts
      ? {
          dir: mkdtempSync(path.join(os.tmpdir(), 'knolo-precommit-staged-')),
          next: 0,
        }
      : null;
  try {
    for (const entry of packs) {
      results.push(verifyPack(rootDir, cliPath, entry, stagedContext));
    }
    for (const entry of images) {
      results.push(verifyImage(rootDir, cliPath, entry, stagedContext));
    }
    for (const pair of receiptBundles) {
      results.push(verifyReceiptBundle(rootDir, cliPath, pair, stagedContext));
    }
  } finally {
    if (stagedContext) {
      rmSync(stagedContext.dir, { recursive: true, force: true });
    }
  }

  const ok = results.every((row) => row.status === 'pass');
  if (opts.json) {
    console.log(
      JSON.stringify(
        {
          ok,
          stagedOnly: opts.staged,
          checked: results.length,
          results,
          notice:
            'Verification checks integrity against declared evidence. It does not mean a claim is true.',
        },
        null,
        2
      )
    );
  } else if (results.length === 0) {
    console.log('knolo pre-commit: no configured Knolo artifacts staged.');
  } else {
    for (const row of results) {
      const prefix = row.status === 'pass' ? 'PASS' : 'FAIL';
      const suffix = row.detail ? ` — ${row.detail}` : '';
      console.log(`[${prefix}] ${row.check}: ${row.artifact}${suffix}`);
    }
    console.log(
      'Notice: verification checks integrity against declared evidence, not truth.'
    );
  }
  return ok ? 0 : 1;
}

try {
  process.exitCode = main();
} catch (error) {
  console.error(
    `knolo pre-commit: ${error instanceof Error ? error.message : String(error)}`
  );
  process.exitCode = 1;
}
