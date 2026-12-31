import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { lstat, readdir } from 'node:fs/promises';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';

const SUPPORTED_EXTENSIONS = new Set(['.md', '.txt', '.json']);
const SKIP_DIRS = new Set([
  'node_modules',
  'dist',
  '.git',
  '.dfx',
  '.cargo-target',
]);
const CONFIG_FILE = 'knolo.config.json';
const DISCLAIMER =
  'A freshness receipt checks declared metadata against --as-of. It does not verify claim truth.';

export function freshnessHelpText() {
  return `Usage: knolo freshness [<path-or-image>] [--as-of YYYY-MM-DD] [--expiring-within <days>] [--require-review-by] [--allow-missing-owner] [--allow-missing-source] [--fail-on-expiring] [--out <receipt.json>] [--json]
       knolo freshness verify <receipt.json> [--pack <image.v5>] [--baseline <prior.json> [--fail-on-new-errors]] [--json]

Audits claim-level and source-file freshness (review_by, owner, source) deterministically without calling a model or contacting the network.
Pass a V5 Knowledge Image (.v5 / .knolo), a source file (.md, .txt, .json), or a source folder. When omitted, reads configured sources from knolo.config.json.
Exits 0 when no error findings occur, and exits 1 when expired, invalid review_by, or required owner/source findings block the gate.
verify recomputes the receipt digest and, when --pack is given, replays the check against the V5 image.
--baseline compares verified findings under the same scope and policy. --fail-on-new-errors exits 1 for added errors.
${DISCLAIMER}`;
}

export async function runFreshnessCli(
  args,
  {
    core,
    cwd = process.cwd(),
    print = console.log,
    now = () => new Date(),
  } = {}
) {
  if (!core) {
    throw new Error('Could not load @knolo/core for knolo freshness.');
  }
  if (args[0] === 'verify') {
    return runFreshnessVerify(args.slice(1), { core, cwd, print });
  }
  return runFreshnessCheck(args, { core, cwd, print, now });
}

async function runFreshnessCheck(args, { core, cwd, print, now }) {
  const { positional, flags } = parseCheckArgs(args);
  if (positional.length > 1) {
    throw new Error(freshnessHelpText());
  }

  const asOf = flags.asOf ?? formatUtcDate(now());
  const options = {
    asOf,
    ...(flags.expiringWithinDays !== undefined
      ? { expiringWithinDays: flags.expiringWithinDays }
      : {}),
    requireOwner: !flags.allowMissingOwner,
    requireSource: !flags.allowMissingSource,
    requireReviewBy: Boolean(flags.requireReviewBy),
    failOnExpiring: Boolean(flags.failOnExpiring),
  };

  const outPath = flags.out ? path.resolve(cwd, flags.out) : undefined;
  let receipt;
  if (positional.length === 1) {
    const targetPath = path.resolve(cwd, positional[0]);
    if (!existsSync(targetPath)) {
      throw new Error(`Target path not found: ${positional[0]}`);
    }
    const stats = await lstat(targetPath);
    if (stats.isSymbolicLink()) {
      throw new Error(`Refusing to follow symbolic link: ${positional[0]}`);
    }
    if (stats.isFile()) {
      if (outPath === targetPath) {
        throw new Error(
          `Refusing to overwrite the input file with --out: ${positional[0]}`
        );
      }
      const bytes = Uint8Array.from(readFileSync(targetPath));
      if (core.isKnowledgeImageV5?.(bytes)) {
        receipt = core.checkKnowledgeImageFreshnessV5(bytes, options);
      } else {
        const entries = collectEntriesFromFile(
          targetPath,
          path.dirname(targetPath)
        );
        receipt = core.checkKnowledgeFreshnessEntriesV1(entries, options);
      }
    } else if (stats.isDirectory()) {
      const files = await walkSourceDir(targetPath);
      const entries = collectEntriesFromFiles(
        excludeOutputReceipt(files, outPath, core),
        targetPath
      );
      receipt = core.checkKnowledgeFreshnessEntriesV1(entries, options);
    } else {
      throw new Error(`Target must be a file or directory: ${positional[0]}`);
    }
  } else {
    const files = await collectConfigSources(cwd);
    const entries = collectEntriesFromFiles(
      excludeOutputReceipt(files, outPath, core),
      cwd
    );
    receipt = core.checkKnowledgeFreshnessEntriesV1(entries, options);
  }

  if (outPath) {
    mkdirSync(path.dirname(outPath), { recursive: true });
    writeFileSync(outPath, `${JSON.stringify(receipt, null, 2)}\n`, 'utf8');
  }

  if (flags.json) {
    print(JSON.stringify(receipt, null, 2));
  } else {
    print(renderReceiptTable(receipt));
  }

  return {
    exitCode: receipt.ok ? 0 : 1,
    receipt,
  };
}

async function runFreshnessVerify(args, { core, cwd, print }) {
  const { positional, flags } = parseVerifyArgs(args);
  if (positional.length !== 1) {
    throw new Error(
      'Usage: knolo freshness verify <receipt.json> [--pack <image.v5>] [--baseline <prior.json> [--fail-on-new-errors]] [--json]'
    );
  }
  const parsed = await readReceipt(cwd, positional[0]);
  let imageBytes;
  if (flags.pack) {
    const packPath = path.resolve(cwd, flags.pack);
    if (!existsSync(packPath)) {
      throw new Error(`Pack file not found: ${flags.pack}`);
    }
    if ((await lstat(packPath)).isSymbolicLink()) {
      throw new Error(`Refusing to follow symbolic link: ${flags.pack}`);
    }
    imageBytes = Uint8Array.from(readFileSync(packPath));
  }

  const verified = core.verifyKnowledgeFreshnessReceiptV1(parsed, imageBytes);
  let verification = verified;
  if (flags.baseline) {
    const prior = await readReceipt(cwd, flags.baseline);
    core.verifyKnowledgeFreshnessReceiptV1(prior);
    verification = { ...verified, baseline: compareFindings(prior, parsed) };
  }
  if (flags.json) {
    print(JSON.stringify(verification, null, 2));
  } else {
    print(
      `verified ${verification.version} (${verification.scope}, asOf=${verification.asOf}, receiptOk=${verification.receiptOk}, replayedImage=${verification.replayedImage}) ${verification.receiptDigest}`
    );
    if (verification.baseline) print(renderComparison(verification.baseline));
  }
  const failed = flags.failOnNewErrors && verification.baseline.newErrors > 0;
  return { exitCode: failed ? 1 : 0, verification };
}

async function readReceipt(cwd, file) {
  const receiptPath = path.resolve(cwd, file);
  if (!existsSync(receiptPath)) {
    throw new Error(`Receipt file not found: ${file}`);
  }
  if ((await lstat(receiptPath)).isSymbolicLink()) {
    throw new Error(`Refusing to follow symbolic link: ${file}`);
  }
  try {
    return JSON.parse(readFileSync(receiptPath, 'utf8'));
  } catch (error) {
    throw new Error(
      `Receipt JSON is invalid: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

function compareFindings(prior, current) {
  if (prior.scope !== current.scope)
    throw new Error('Freshness comparison requires the same scope.');
  if (!isDeepStrictEqual(prior.policy, current.policy))
    throw new Error('Freshness comparison requires the same policy.');

  // Findings are a multiset. A day passing changes the detail and countdown
  // without creating a new issue. A warning becoming an error does count.
  const groups = new Map();
  function count(receipt, side) {
    for (const finding of receipt.findings) {
      const { code, severity, subjectId, path, claimId } = finding;
      const key = JSON.stringify([subjectId, path, claimId, code, severity]);
      if (!groups.has(key))
        groups.set(key, {
          code,
          severity,
          subjectId,
          path,
          claimId,
          before: 0,
          after: 0,
        });
      groups.get(key)[side]++;
    }
  }
  count(prior, 'before');
  count(current, 'after');

  const changes = [];
  let unchanged = 0;
  let newErrors = 0;
  let newWarnings = 0;
  for (const row of groups.values()) {
    unchanged += Math.min(row.before, row.after);
    const delta = row.after - row.before;
    if (delta === 0) continue;
    changes.push(row);
    if (delta > 0) {
      if (row.severity === 'error') newErrors += delta;
      else newWarnings += delta;
    }
  }
  return {
    asOf: prior.asOf,
    receiptDigest: prior.receiptDigest,
    newErrors,
    newWarnings,
    unchanged,
    changes,
  };
}

function renderComparison(baseline) {
  const lines = [
    `baseline asOf=${baseline.asOf} ${baseline.receiptDigest}`,
    `newErrors=${baseline.newErrors} newWarnings=${baseline.newWarnings} unchanged=${baseline.unchanged}`,
  ];
  for (const row of baseline.changes) {
    const delta = row.after - row.before;
    lines.push(
      `${delta > 0 ? '+' : ''}${delta} ${row.severity} ${row.code} ${JSON.stringify(row.subjectId)}`
    );
  }
  return lines.join('\n');
}

function excludeOutputReceipt(files, outPath, core) {
  if (!outPath) return files;
  return files.filter((filePath) => {
    if (path.resolve(filePath) !== outPath) return true;
    try {
      const prior = JSON.parse(readFileSync(outPath, 'utf8'));
      core.verifyKnowledgeFreshnessReceiptV1(prior);
      return false;
    } catch {
      throw new Error(
        `Refusing to overwrite source file at --out because it is not a valid freshness receipt: ${outPath}`
      );
    }
  });
}

async function collectConfigSources(cwd) {
  const configPath = path.resolve(cwd, CONFIG_FILE);
  if (!existsSync(configPath)) {
    throw new Error(
      `${CONFIG_FILE} not found. Pass a path or V5 image: knolo freshness <path-or-image>.`
    );
  }
  const config = JSON.parse(readFileSync(configPath, 'utf8'));
  if (
    !config ||
    !Array.isArray(config.sources) ||
    config.sources.length === 0
  ) {
    throw new Error(`${CONFIG_FILE} must define a non-empty sources array.`);
  }
  const files = [];
  for (const source of config.sources) {
    if (!source || typeof source.path !== 'string') {
      throw new Error(`Invalid source entry in ${CONFIG_FILE}.`);
    }
    const resolved = path.resolve(cwd, source.path);
    if (!existsSync(resolved)) {
      throw new Error(
        `Configured source "${source.name ?? source.path}" not found at ${source.path}.`
      );
    }
    const stats = await lstat(resolved);
    if (stats.isSymbolicLink()) continue;
    if (stats.isFile()) {
      if (SUPPORTED_EXTENSIONS.has(path.extname(resolved).toLowerCase())) {
        files.push(resolved);
      }
    } else if (stats.isDirectory()) {
      files.push(...(await walkSourceDir(resolved)));
    }
  }
  return files;
}

async function walkSourceDir(dir) {
  const out = [];
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      out.push(...(await walkSourceDir(full)));
    } else if (
      entry.isFile() &&
      SUPPORTED_EXTENSIONS.has(path.extname(entry.name).toLowerCase())
    ) {
      out.push(full);
    }
  }
  return out;
}

function collectEntriesFromFiles(files, rootDir) {
  const ordered = files.map((filePath) => {
    const rel = path.relative(rootDir, filePath).replace(/\\/g, '/');
    return { filePath, rel, key: Buffer.from(rel, 'utf8') };
  });
  ordered.sort((a, b) => Buffer.compare(a.key, b.key));
  const entries = [];
  for (const { filePath, rel } of ordered) {
    entries.push(...entriesFromFile(filePath, rel));
  }
  return entries;
}

function collectEntriesFromFile(filePath, rootDir) {
  const rel = path.relative(rootDir, filePath).replace(/\\/g, '/');
  return entriesFromFile(filePath, rel);
}

function entriesFromFile(filePath, relPath) {
  const ext = path.extname(filePath).toLowerCase();
  if (!SUPPORTED_EXTENSIONS.has(ext)) {
    throw new Error(
      `Unsupported file type for freshness check: ${relPath}. Expected .md, .txt, .json, or a V5 Knowledge Image.`
    );
  }
  const text = readFileSync(filePath, 'utf8');
  if (ext !== '.json') {
    return [
      {
        id: relPath,
        path: relPath,
        kind: 'source',
        text,
      },
    ];
  }

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(
      `Invalid JSON in ${relPath}: ${error instanceof Error ? error.message : String(error)}`
    );
  }

  const claimRows = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray(parsed.claims)
      ? parsed.claims
      : null;

  if (claimRows !== null) {
    const parentMeta =
      parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? pickOwnMeta(parsed)
        : {};
    return claimRows.map((row, idx) => {
      if (!row || typeof row !== 'object' || Array.isArray(row)) {
        throw new Error(`Claim entry ${idx} in ${relPath} must be an object.`);
      }
      const claimMeta = mergeParentAndClaimMeta(parentMeta, pickOwnMeta(row));
      const claimId =
        nonEmpty(row.claim_id) ??
        nonEmpty(row.claimId) ??
        nonEmpty(row.id) ??
        `claim-${idx + 1}`;
      return {
        id: `${relPath}#${claimId}`,
        path: relPath,
        claimId,
        kind: 'claim',
        meta: claimMeta,
      };
    });
  }

  if (parsed && typeof parsed === 'object') {
    return [
      {
        id: relPath,
        path: relPath,
        kind: 'claim',
        meta: pickOwnMeta(parsed),
      },
    ];
  }
  throw new Error(`JSON source ${relPath} must be an object or array.`);
}

function mergeParentAndClaimMeta(parentMeta, childMeta) {
  const merged = {};
  const childHasReviewBy =
    hasValidReviewField(childMeta, 'review_by') ||
    hasValidReviewField(childMeta, 'reviewBy');

  if (childHasReviewBy) {
    if (Object.prototype.hasOwnProperty.call(childMeta, 'review_by')) {
      merged.review_by = childMeta.review_by;
    }
    if (Object.prototype.hasOwnProperty.call(childMeta, 'reviewBy')) {
      merged.reviewBy = childMeta.reviewBy;
    }
  } else {
    if (Object.prototype.hasOwnProperty.call(parentMeta, 'review_by')) {
      merged.review_by = parentMeta.review_by;
    }
    if (Object.prototype.hasOwnProperty.call(parentMeta, 'reviewBy')) {
      merged.reviewBy = parentMeta.reviewBy;
    }
  }

  const owner = nonEmpty(childMeta.owner) ?? nonEmpty(parentMeta.owner);
  if (owner !== undefined) merged.owner = owner;

  const source = nonEmpty(childMeta.source) ?? nonEmpty(parentMeta.source);
  if (source !== undefined) merged.source = source;

  const claimId =
    nonEmpty(childMeta.claim_id) ??
    nonEmpty(childMeta.claimId) ??
    nonEmpty(parentMeta.claim_id) ??
    nonEmpty(parentMeta.claimId);
  if (claimId !== undefined) merged.claimId = claimId;

  return merged;
}

function hasValidReviewField(meta, key) {
  if (!Object.prototype.hasOwnProperty.call(meta, key)) return false;
  const val = meta[key];
  if (val === undefined || val === null) return false;
  if (typeof val === 'string' && !val.trim()) return false;
  return true;
}

function pickOwnMeta(obj) {
  const meta = {};
  for (const key of [
    'review_by',
    'reviewBy',
    'owner',
    'source',
    'claim_id',
    'claimId',
  ]) {
    if (
      Object.prototype.hasOwnProperty.call(obj, key) &&
      obj[key] !== undefined
    ) {
      meta[key] = obj[key];
    }
  }
  return meta;
}

function nonEmpty(value) {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed || undefined;
}

function parseCheckArgs(args) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--json') {
      flags.json = true;
    } else if (arg === '--require-review-by') {
      flags.requireReviewBy = true;
    } else if (arg === '--allow-missing-owner') {
      flags.allowMissingOwner = true;
    } else if (arg === '--allow-missing-source') {
      flags.allowMissingSource = true;
    } else if (arg === '--fail-on-expiring') {
      flags.failOnExpiring = true;
    } else if (arg === '--as-of') {
      if (flags.asOf !== undefined) {
        throw new Error('Duplicate flag for freshness: --as-of');
      }
      flags.asOf = readFlagValue(args, ++i, '--as-of');
    } else if (arg === '--expiring-within') {
      if (flags.expiringWithinDays !== undefined) {
        throw new Error('Duplicate flag for freshness: --expiring-within');
      }
      const raw = readFlagValue(args, ++i, '--expiring-within');
      if (!/^\d+$/.test(raw)) {
        throw new Error('--expiring-within must be a non-negative integer.');
      }
      flags.expiringWithinDays = Number(raw);
    } else if (arg === '--out') {
      if (flags.out !== undefined) {
        throw new Error('Duplicate flag for freshness: --out');
      }
      flags.out = readFlagValue(args, ++i, '--out');
    } else if (
      arg.startsWith('--') ||
      (arg.startsWith('-') && arg.length > 1)
    ) {
      throw new Error(`Unknown flag for freshness: ${arg}`);
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

function parseVerifyArgs(args) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--json') {
      flags.json = true;
    } else if (arg === '--baseline') {
      if (flags.baseline !== undefined)
        throw new Error('Duplicate flag for freshness verify: --baseline');
      flags.baseline = readFlagValue(args, ++i, '--baseline');
    } else if (arg === '--fail-on-new-errors') {
      flags.failOnNewErrors = true;
    } else if (arg === '--pack') {
      if (flags.pack !== undefined) {
        throw new Error('Duplicate flag for freshness verify: --pack');
      }
      flags.pack = readFlagValue(args, ++i, '--pack');
    } else if (
      arg.startsWith('--') ||
      (arg.startsWith('-') && arg.length > 1)
    ) {
      throw new Error(`Unknown flag for freshness verify: ${arg}`);
    } else {
      positional.push(arg);
    }
  }
  if (flags.failOnNewErrors && !flags.baseline)
    throw new Error('--fail-on-new-errors requires --baseline.');
  return { positional, flags };
}

function readFlagValue(args, index, flag) {
  const value = args[index];
  if (value === undefined || !value.trim() || value.startsWith('--')) {
    throw new Error(`Missing value for ${flag}`);
  }
  return value.trim();
}

function formatUtcDate(date) {
  const year = String(date.getUTCFullYear()).padStart(4, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function renderReceiptTable(receipt) {
  const lines = [
    `freshness ${receipt.ok ? 'ok' : 'failed'} (${receipt.scope}, asOf=${receipt.asOf})`,
    `checked=${receipt.summary.checked} fresh=${receipt.summary.fresh} expiring=${receipt.summary.expiring} expired=${receipt.summary.expired} invalid=${receipt.summary.invalidReviewBy} missingReviewBy=${receipt.summary.missingReviewBy} missingOwner=${receipt.summary.missingOwner} missingSource=${receipt.summary.missingSource}`,
  ];
  if (receipt.findings.length > 0) {
    const header = ['SEVERITY', 'CODE', 'SUBJECT', 'DETAIL'];
    const rows = receipt.findings.map((f) => [
      f.severity,
      f.code,
      f.subjectId,
      f.detail,
    ]);
    const widths = header.map((col, idx) =>
      Math.max(col.length, ...rows.map((r) => r[idx].length))
    );
    const fmt = (cells) =>
      cells
        .map((c, idx) => c.padEnd(widths[idx]))
        .join('  ')
        .trimEnd();
    lines.push(fmt(header), ...rows.map(fmt));
  }
  lines.push(`receiptDigest=${receipt.receiptDigest}`);
  lines.push(DISCLAIMER);
  return lines.join('\n');
}
