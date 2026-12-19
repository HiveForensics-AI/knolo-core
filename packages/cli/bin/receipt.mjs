import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { lstat } from 'node:fs/promises';
import {
  mkdir,
  readdir,
  readFile,
  link,
  rmdir,
  stat,
  unlink,
  writeFile,
} from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { cachePath } from './registry/lockfile.mjs';

const MAX_IMAGE_BYTES = 512 * 1024 * 1024;
const QUERY_VERSION = 'openclaw-knolo-query-v1';
const EVIDENCE_VERSION = 'knolo-mcp-evidence-receipt-v1';
const BUNDLE_VERSION = 'knolo-receipt-bundle-v1';
const EXPORT_MANIFEST_VERSION = 'knolo-receipt-export-manifest-v1';
const ANSWER_VERSION = 'knolo-verified-answer-v1';
const QUERY_ID = /^qr_[a-f0-9]{24}$/;
const EVIDENCE_ID = /^er_[a-f0-9]{24}$/;
const PACK_REF = /^([a-z0-9-]+)\/([a-z0-9-]+)@([^@\s]+)$/;
const HEX_64 = /^[a-f0-9]{64}$/;

export async function runReceiptCli(args, options = {}) {
  const action = args[0];
  if (action === 'export') return exportReceipt(args.slice(1), options);
  if (action === 'verify') return verifyBundle(args.slice(1), options);
  if (action === 'cite') return citeBundle(args.slice(1), options);
  if (action === 'summary') return summarizeBundles(args.slice(1), options);
  throw new Error(usage());
}

function usage() {
  return `Usage: knolo receipt export <receipt-id> [--audit-dir <dir> | --config <knolo-mcp.json>] [--policy <policy.json>] [--out <file>] [--pack-ref <publisher/slug@version>] [--principal <id>] [--redact]
       knolo receipt export --all [--audit-dir <dir> | --config <knolo-mcp.json>] [--policy <policy.json>] --out <dir> [--pack-ref <publisher/slug@version>] [--principal <id>] [--redact]
       knolo receipt verify <bundle.json> --pack <image | publisher/slug@version>
       knolo receipt cite <bundle.json> --pack <image | publisher/slug@version> [--out <file>]
       knolo receipt summary <bundle.json | dir>... --pack <image | publisher/slug@version> [--pack ...] [--out <file>] [--allow-empty]

Exports a portable bundle for an openclaw-knolo-query-v1 or knolo-mcp-evidence-receipt-v1 record.
With --all, walks auditDir, exports qualifying query receipts to --out <dir>, and writes manifest.json.
Verify checks that bundle against a local image file or a lockfile cache entry.
cite prints a knolo-verified-answer-v1 object after that check succeeds.
A publisher/slug@version pack is read from knolo.lock.json and the local cache.
Receipt verify does not contact a registry. The image is not rebuilt.
A receipt is an integrity check. It does not mean a claim is proven.
--redact omits the caller. It does not remove the query text.
Evidence verify checks the record digest and the image pins. It does not replay the tool.
summary verifies every portable bundle in the listed files and directories (not recursive) and prints one
knolo-receipt-summary-v1 report with per-bundle results and counts. Repeat --pack when bundles pin
different images. It exits 1 when any bundle fails, and when nothing was checked unless --allow-empty.
summary writes nothing unless --out names a new file. It does not contact a registry.`;
}

async function exportReceipt(args, options) {
  const { positional, flags } = parseFlags(args);
  if (flags.all) {
    if (positional.length !== 0) throw new Error(usage());
    return exportAllReceipts(flags, options);
  }
  const receiptId = positional[0];
  if (!receiptId || positional.length !== 1) throw new Error(usage());
  if (!QUERY_ID.test(receiptId) && !EVIDENCE_ID.test(receiptId)) {
    throw new Error('Receipt id is invalid. Nothing was written.');
  }
  const cwd = options.cwd ?? process.cwd();
  const core = requiredCore(options.core);
  const config = flags.config
    ? await readJson(path.resolve(cwd, flags.config), 'knolo-mcp.json')
    : null;
  const auditDir = resolveAuditDir(flags, config, cwd);
  const receiptPath = path.join(auditDir, `${receiptId}.json`);
  const receipt = await readJson(receiptPath, 'Receipt');
  if (!receipt || typeof receipt !== 'object' || Array.isArray(receipt)) {
    throw new Error('Receipt must be a JSON object. Nothing was written.');
  }
  if (receipt.receiptId !== receiptId) {
    throw new Error('Receipt id does not match the file. Nothing was written.');
  }
  const bundle = await buildAndValidateBundle(receipt, {
    config,
    flags,
    cwd,
    core,
    imageCache: new Map(),
  });
  const serialized = `${JSON.stringify(bundle, null, 2)}\n`;
  if (!flags.out) {
    (options.print ?? console.log)(serialized.trimEnd());
    return bundle;
  }
  const outPath = path.resolve(cwd, flags.out);
  await writeNewFile(outPath, serialized);
  (options.print ?? console.log)(
    JSON.stringify({
      ok: true,
      action: 'export',
      out: outPath,
      redactedCaller: flags.redact,
    })
  );
  return bundle;
}

async function exportAllReceipts(flags, options) {
  const outTarget = flags.outDir ?? flags.out;
  if (!outTarget) {
    throw new Error('Batch export requires --out <dir>. Nothing was written.');
  }
  if (flags.packRef && !PACK_REF.test(flags.packRef)) {
    throw new Error(
      'Pack reference must be publisher/slug@version. Nothing was written.'
    );
  }
  const cwd = options.cwd ?? process.cwd();
  const core = requiredCore(options.core);
  const config = flags.config
    ? await readJson(path.resolve(cwd, flags.config), 'knolo-mcp.json')
    : null;
  const auditDir = resolveAuditDir(flags, config, cwd);
  const entries = await readAuditDirEntries(auditDir);
  const outDir = path.resolve(cwd, outTarget);
  const outExisted = await assertDirectoryTarget(outDir);

  const imageCache = new Map();
  const prepared = [];
  const skipped = [];

  for (const entry of entries) {
    if (!entry.isFile()) {
      skipped.push({
        file: entry.name,
        reason: entry.isDirectory() ? 'directory' : 'non-file',
      });
      continue;
    }
    if (!entry.name.endsWith('.json')) {
      skipped.push({ file: entry.name, reason: 'non-json' });
      continue;
    }
    const stem = entry.name.slice(0, -'.json'.length);
    const looksLikeQueryFile = stem.startsWith('qr_');
    const filePath = path.join(auditDir, entry.name);
    let record;
    try {
      record = await readJson(filePath, 'Receipt');
    } catch (error) {
      if (looksLikeQueryFile) {
        throw new Error(`${messageOf(error)} Nothing was written.`);
      }
      skipped.push({ file: entry.name, reason: 'invalid-json' });
      continue;
    }
    if (!record || typeof record !== 'object' || Array.isArray(record)) {
      if (looksLikeQueryFile) {
        throw new Error(
          `Receipt ${entry.name} must be a JSON object. Nothing was written.`
        );
      }
      skipped.push({ file: entry.name, reason: 'non-query-receipt' });
      continue;
    }
    if (record.version !== QUERY_VERSION) {
      if (looksLikeQueryFile) {
        throw new Error(
          `Unsupported receipt version in ${entry.name}. Nothing was written.`
        );
      }
      skipped.push({
        file: entry.name,
        reason: 'non-query-receipt',
        ...(typeof record.version === 'string'
          ? { version: record.version }
          : {}),
      });
      continue;
    }
    if (
      typeof record.receiptId !== 'string' ||
      !QUERY_ID.test(record.receiptId) ||
      record.receiptId !== stem
    ) {
      throw new Error(
        `Receipt id does not match ${entry.name}. Nothing was written.`
      );
    }
    const bundle = await buildAndValidateBundle(record, {
      config,
      flags,
      cwd,
      core,
      imageCache,
    });
    const fileName = `${record.receiptId}.receipt.json`;
    const serialized = `${JSON.stringify(bundle, null, 2)}\n`;
    prepared.push({
      receiptId: record.receiptId,
      fileName,
      serialized,
      bundleSha256: `sha256-${digest(Buffer.from(serialized, 'utf8'))}`,
      bundle,
      createdAt: typeof record.createdAt === 'string' ? record.createdAt : null,
      imageId: typeof record.imageId === 'string' ? record.imageId : null,
    });
  }

  const manifest = {
    version: EXPORT_MANIFEST_VERSION,
    auditDir,
    redactedCaller: flags.redact,
    exportedCount: prepared.length,
    skippedCount: skipped.length,
    entries: prepared.map((item) => ({
      receiptId: item.receiptId,
      file: item.fileName,
      bundleSha256: item.bundleSha256,
      type: item.bundle.type,
      createdAt: item.createdAt,
      imageId: item.imageId,
      pack: item.bundle.pack,
      principal: item.bundle.principal,
      redactedCaller: flags.redact,
    })),
    skipped,
  };
  const manifestPath = path.join(outDir, 'manifest.json');
  const manifestSerialized = `${JSON.stringify(manifest, null, 2)}\n`;

  const writtenFiles = [];
  try {
    await mkdir(outDir, { recursive: true, mode: 0o700 });
    for (const item of prepared) {
      const target = path.join(outDir, item.fileName);
      await writeNewFile(target, item.serialized, { batch: true });
      writtenFiles.push(target);
    }
    await writeNewFile(manifestPath, manifestSerialized, { batch: true });
    writtenFiles.push(manifestPath);
  } catch (error) {
    for (const file of writtenFiles) {
      await unlink(file).catch(() => {});
    }
    if (!outExisted) {
      // Another exporter may have published here after our preflight.
      // Remove only an empty directory, never its remaining contents.
      await rmdir(outDir).catch(() => {});
    }
    throw new Error(`${messageOf(error)} Nothing was written.`);
  }

  (options.print ?? console.log)(
    JSON.stringify({
      ok: true,
      action: 'export-all',
      outDir,
      manifest: manifestPath,
      exportedCount: prepared.length,
      skippedCount: skipped.length,
      redactedCaller: flags.redact,
    })
  );
  return manifest;
}

async function buildAndValidateBundle(
  receipt,
  { config, flags, cwd, core, imageCache }
) {
  const mount = findMount(config, receipt);
  const policy = await loadPolicy(flags, mount, cwd);
  const principal = resolvePrincipal(receipt, flags);
  if (flags.packRef && !PACK_REF.test(flags.packRef)) {
    throw new Error(
      'Pack reference must be publisher/slug@version. Nothing was written.'
    );
  }
  const bundle = {
    version: BUNDLE_VERSION,
    type: receipt.version,
    pack: {
      byteSha256: receipt.byteSha256,
      stateRoot: receipt.stateRoot,
      ...(flags.packRef ? { reference: flags.packRef } : {}),
    },
    principal,
    policy,
    redacted: flags.redact ? { caller: true } : null,
    receipt: flags.redact ? redactReceipt(receipt) : receipt,
  };
  if (bundle.type !== QUERY_VERSION && bundle.type !== EVIDENCE_VERSION) {
    throw new Error('Unsupported receipt version. Nothing was written.');
  }
  if (mount?.path) {
    const resolvedMountPath = path.resolve(cwd, mount.path);
    let cached = imageCache.get(resolvedMountPath);
    if (!cached) {
      const bytes = await readImage(resolvedMountPath);
      cached = { bytes, sha256: digest(bytes) };
      imageCache.set(resolvedMountPath, cached);
    }
    if (cached.sha256 !== receipt.byteSha256) {
      throw new Error(
        'Receipt byte digest does not match the mounted image. Nothing was written.'
      );
    }
    try {
      core.verifyKnoloReceiptBundleV1(bundle, cached.bytes);
    } catch (error) {
      throw new Error(`${messageOf(error)} Nothing was written.`);
    }
  }
  return bundle;
}

async function readAuditDirEntries(auditDir) {
  let entries;
  try {
    entries = await readdir(auditDir, { withFileTypes: true });
  } catch (error) {
    if (error?.code === 'ENOENT') {
      throw new Error(
        `Audit directory was not found: ${auditDir}. Nothing was written.`
      );
    }
    if (error?.code === 'ENOTDIR') {
      throw new Error(
        `Audit path is not a directory: ${auditDir}. Nothing was written.`
      );
    }
    throw new Error(`${messageOf(error)} Nothing was written.`);
  }
  return entries.sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0
  );
}

async function assertDirectoryTarget(outDir) {
  try {
    const info = await stat(outDir);
    if (!info.isDirectory()) {
      throw new Error(
        `Batch export --out path is not a directory: ${outDir}. Nothing was written.`
      );
    }
    return true;
  } catch (error) {
    if (error?.code === 'ENOENT') return false;
    throw error;
  }
}

const SUMMARY_VERSION = 'knolo-receipt-summary-v1';
const MAX_SUMMARY_FILES = 10000;

function summaryUsage() {
  return 'Usage: knolo receipt summary <bundle.json | dir>... --pack <image | publisher/slug@version> [--pack ...] [--out <file>] [--allow-empty]';
}

function parseSummaryArgs(args) {
  const positional = [];
  const packs = [];
  let out = null;
  let allowEmpty = false;
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--pack' || arg === '--out') {
      const value = args[index + 1];
      if (!value || value.startsWith('--'))
        throw new Error(arg + ' requires a value. ' + summaryUsage());
      index += 1;
      if (arg === '--pack') packs.push(value);
      else {
        if (out !== null) throw new Error('--out may be given only once.');
        out = value;
      }
      continue;
    }
    if (arg === '--allow-empty') {
      allowEmpty = true;
      continue;
    }
    if (arg.startsWith('--'))
      throw new Error('Unknown option ' + arg + '. ' + summaryUsage());
    positional.push(arg);
  }
  if (positional.length === 0 || packs.length === 0)
    throw new Error(summaryUsage());
  return { positional, packs, out, allowEmpty };
}

function compareText(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function bump(map, key) {
  if (typeof key !== 'string' || key.length === 0) return;
  map[key] = Object.hasOwn(map, key) ? map[key] + 1 : 1;
}

function sortedCounts(map) {
  const out = {};
  for (const key of Object.keys(map).sort(compareText)) out[key] = map[key];
  return out;
}

// Collect bundle files from explicit files and directories. Directories are
// not walked recursively. Only regular files are read; symlinks are skipped
// inside directories and refused when named directly.
async function collectSummaryInputs(positional, cwd) {
  const files = [];
  const skipped = [];
  const seen = new Set();
  const addFile = (absolute, label) => {
    if (seen.has(absolute)) return;
    seen.add(absolute);
    files.push({ absolute, label });
  };
  for (const item of positional) {
    const absolute = path.resolve(cwd, item);
    let info;
    try {
      info = await lstat(absolute);
    } catch (error) {
      if (error?.code === 'ENOENT')
        throw new Error('Path was not found: ' + absolute);
      throw error;
    }
    if (info.isSymbolicLink()) {
      throw new Error('Path must not be a symbolic link: ' + absolute);
    }
    if (info.isDirectory()) {
      const entries = await readdir(absolute, { withFileTypes: true });
      entries.sort((a, b) => compareText(a.name, b.name));
      for (const entry of entries) {
        const child = path.join(absolute, entry.name);
        const label = path.join(item, entry.name);
        if (entry.isSymbolicLink()) {
          skipped.push({ file: label, reason: 'symlink' });
        } else if (entry.isDirectory()) {
          skipped.push({ file: label, reason: 'directory' });
        } else if (!entry.isFile()) {
          skipped.push({ file: label, reason: 'non-file' });
        } else if (!entry.name.toLowerCase().endsWith('.json')) {
          skipped.push({ file: label, reason: 'non-json' });
        } else {
          addFile(child, label);
        }
      }
      continue;
    }
    if (!info.isFile())
      throw new Error(
        'Path must be a regular file or a directory: ' + absolute
      );
    addFile(absolute, item);
  }
  if (files.length > MAX_SUMMARY_FILES) {
    throw new Error(
      'Receipt summary reads at most ' + MAX_SUMMARY_FILES + ' JSON files.'
    );
  }
  return { files, skipped };
}

async function summarizeBundles(args, options) {
  const { positional, packs, out, allowEmpty } = parseSummaryArgs(args);
  for (const spec of packs) {
    if (/^https?:\/\//i.test(spec)) {
      throw new Error('Receipt summary does not contact a registry.');
    }
  }
  const cwd = options.cwd ?? process.cwd();
  const homeDir = options.homeDir ?? homedir();
  const core = requiredCore(options.core);
  const outPath = out ? path.resolve(cwd, out) : null;
  if (outPath) refuseOverwrite(outPath);

  // Resolve and read every --pack once. A pack that cannot be read or is not
  // a valid V5 image is a usage problem, not a failed bundle.
  const images = [];
  for (const spec of packs) {
    const resolved = await resolvePack(spec, cwd, homeDir, 'summary');
    let bytes;
    try {
      bytes = await readImage(resolved.filePath);
    } catch (error) {
      if (resolved.reference && error?.code === 'ENOENT') {
        throw new Error(
          'Pack ' +
            resolved.reference +
            ' is not in the local cache. Receipt summary does not contact a registry.'
        );
      }
      throw error;
    }
    const sha256 = digest(bytes);
    if (resolved.sha256 && resolved.sha256 !== sha256) {
      throw new Error('Image bytes do not match the lockfile pin: ' + spec);
    }
    let image;
    try {
      image = core.mountKnowledgeImageV5(bytes);
    } catch (error) {
      throw new Error(
        'Image failed V5 verification (' + spec + '): ' + messageOf(error)
      );
    }
    if (resolved.stateRoot && image.stateRoot !== resolved.stateRoot) {
      throw new Error(
        'Image stateRoot does not match the lockfile pin: ' + spec
      );
    }
    if (
      !images.some(
        (existing) =>
          existing.byteSha256 === sha256 &&
          existing.reference === resolved.reference
      )
    ) {
      images.push({
        spec,
        reference: resolved.reference,
        bytes,
        byteSha256: sha256,
        stateRoot: image.stateRoot,
      });
    }
  }

  const { files, skipped } = await collectSummaryInputs(positional, cwd);
  const results = [];
  const decisions = {};
  const evidenceOutcomes = {};
  const principals = {};
  const packCounts = new Map();
  let verified = 0;
  let queryCount = 0;
  let evidenceCount = 0;
  let redactedCaller = 0;
  let callerPresent = 0;
  let queryTextPresent = 0;
  let duplicates = 0;
  const seenReceipts = new Set();

  for (const file of files) {
    const entry = { file: file.label };
    let raw;
    let bundle;
    try {
      const metadata = await lstat(file.absolute);
      if (!metadata.isFile())
        throw new Error('Receipt bundle must be a regular file.');
      if (metadata.size > MAX_JSON_BYTES)
        throw new Error(
          'Receipt bundle is larger than ' + MAX_JSON_BYTES + ' bytes.'
        );
      raw = await readFile(file.absolute);
      try {
        bundle = JSON.parse(
          decodeUtf8OrThrow(raw, 'Receipt bundle', file.absolute).replace(
            /^\uFEFF/,
            ''
          )
        );
      } catch (error) {
        if (/UTF-8/.test(messageOf(error))) throw error;
        throw new Error('Receipt bundle is invalid JSON.');
      }
    } catch (error) {
      results.push({ ...entry, ok: false, error: messageOf(error) });
      continue;
    }
    if (!bundle || typeof bundle !== 'object' || Array.isArray(bundle)) {
      results.push({
        ...entry,
        ok: false,
        error: 'Receipt bundle must be a JSON object.',
      });
      continue;
    }
    if (bundle.version !== BUNDLE_VERSION) {
      // Inside a directory, JSON files that are not bundles (for example the
      // batch-export manifest.json) are skipped rather than failed.
      const explicit = positional.some(
        (item) => path.resolve(cwd, item) === file.absolute
      );
      if (!explicit) {
        skipped.push({
          file: file.label,
          reason: 'not-a-receipt-bundle',
          ...(typeof bundle.version === 'string'
            ? { version: bundle.version }
            : {}),
        });
        continue;
      }
      results.push({
        ...entry,
        ok: false,
        error: 'Unsupported receipt bundle version.',
      });
      continue;
    }
    entry.bundleSha256 = 'sha256-' + digest(raw);
    const pin =
      typeof bundle.pack?.byteSha256 === 'string'
        ? bundle.pack.byteSha256
        : null;
    const candidates = pin
      ? images.filter((image) => image.byteSha256 === pin)
      : images;
    if (candidates.length === 0) {
      results.push({
        ...entry,
        ok: false,
        ...(pin ? { byteSha256: pin } : {}),
        error: 'No --pack image matches the bundle pack byte digest.',
      });
      continue;
    }
    let report = null;
    let lastError = null;
    for (const image of candidates) {
      if (
        bundle.pack?.reference &&
        image.reference &&
        bundle.pack.reference !== image.reference
      ) {
        lastError = new Error(
          'Receipt bundle pack reference does not match --pack.'
        );
        continue;
      }
      try {
        report = core.verifyKnoloReceiptBundleV1(bundle, image.bytes);
        break;
      } catch (error) {
        lastError = error;
      }
    }
    if (!report) {
      results.push({
        ...entry,
        ok: false,
        ...(pin ? { byteSha256: pin } : {}),
        error: messageOf(
          lastError ?? new Error('Receipt bundle did not verify.')
        ),
      });
      continue;
    }
    verified += 1;
    const isQuery = report.type === QUERY_VERSION;
    if (isQuery) queryCount += 1;
    else evidenceCount += 1;
    if (report.redactedCaller) redactedCaller += 1;
    const receipt =
      bundle.receipt && typeof bundle.receipt === 'object'
        ? bundle.receipt
        : {};
    const hasCaller = Object.hasOwn(receipt, 'caller');
    if (hasCaller) callerPresent += 1;
    const hasQuery = isQuery && typeof receipt.query === 'string';
    if (hasQuery) queryTextPresent += 1;
    if (isQuery) bump(decisions, report.decision);
    if (!isQuery) {
      const status =
        receipt.outcome && typeof receipt.outcome === 'object'
          ? receipt.outcome.status
          : undefined;
      bump(evidenceOutcomes, status);
    }
    bump(principals, report.principal);
    const key = report.byteSha256 + ' ' + report.stateRoot;
    const packEntry = packCounts.get(key) ?? {
      byteSha256: report.byteSha256,
      stateRoot: report.stateRoot,
      verified: 0,
    };
    packEntry.verified += 1;
    packCounts.set(key, packEntry);
    const receiptKey =
      report.type + ' ' + report.receiptId + ' ' + report.byteSha256;
    const duplicate = seenReceipts.has(receiptKey);
    if (duplicate) duplicates += 1;
    else seenReceipts.add(receiptKey);
    results.push({
      ...entry,
      ok: true,
      type: report.type,
      receiptId: report.receiptId,
      byteSha256: report.byteSha256,
      stateRoot: report.stateRoot,
      principal: report.principal,
      redactedCaller: report.redactedCaller,
      callerPresent: hasCaller,
      integrity: report.integrity,
      ...(isQuery
        ? {
            decision: report.decision,
            query: typeof receipt.query === 'string' ? receipt.query : null,
          }
        : {}),
      ...(!isQuery ? { tool: report.tool, toolReplayed: false } : {}),
      ...(duplicate ? { duplicateReceipt: true } : {}),
    });
  }

  skipped.sort((a, b) => compareText(a.file, b.file));
  const checked = results.length;
  const failed = checked - verified;
  const empty = checked === 0;
  const summary = {
    version: SUMMARY_VERSION,
    ok: failed === 0 && (!empty || allowEmpty),
    checked,
    verified,
    failed,
    skippedCount: skipped.length,
    duplicates,
    query: queryCount,
    evidence: evidenceCount,
    redactedCaller,
    callerPresent,
    queryTextPresent,
    decisions: sortedCounts(decisions),
    evidenceOutcomes: sortedCounts(evidenceOutcomes),
    principals: sortedCounts(principals),
    packs: [...packCounts.values()].sort((a, b) =>
      compareText(a.byteSha256, b.byteSha256)
    ),
    images: images.map((image) => ({
      pack: image.spec,
      byteSha256: image.byteSha256,
      stateRoot: image.stateRoot,
    })),
    results,
    skipped,
    note:
      'A receipt is an integrity check. It does not mean a claim is proven. ' +
      'Evidence bundles check the record digest and pins; the tool is not replayed. ' +
      'Redaction omits the caller, not the query text. If the question is private, do not share the receipt.',
  };
  const serialized = JSON.stringify(summary, null, 2) + '\n';
  if (outPath) await writeNewFile(outPath, serialized);
  (options.print ?? console.log)(serialized.trimEnd());
  if (!summary.ok) process.exitCode = 1;
  return summary;
}

async function verifyBundle(args, options) {
  const { positional, flags } = parseFlags(args);
  const bundlePath = positional[0];
  if (!bundlePath || positional.length !== 1 || !flags.pack)
    throw new Error(usage());
  if (/^https?:\/\//i.test(flags.pack)) {
    throw new Error('Receipt verify does not contact a registry.');
  }
  const cwd = options.cwd ?? process.cwd();
  const homeDir = options.homeDir ?? homedir();
  const core = requiredCore(options.core);
  const bundle = await readJson(
    path.resolve(cwd, bundlePath),
    'Receipt bundle'
  );
  const bytes = await readBundleImage(bundle, flags.pack, 'verify', {
    cwd,
    homeDir,
    core,
  });
  const report = core.verifyKnoloReceiptBundleV1(bundle, bytes);
  (options.print ?? console.log)(JSON.stringify(report, null, 2));
  return report;
}

async function citeBundle(args, options) {
  const { positional, flags } = parseFlags(args);
  const bundlePath = positional[0];
  if (!bundlePath || positional.length !== 1 || !flags.pack) {
    throw new Error(usage());
  }
  if (/^https?:\/\//i.test(flags.pack)) {
    throw new Error('Receipt cite does not contact a registry.');
  }
  const cwd = options.cwd ?? process.cwd();
  const homeDir = options.homeDir ?? homedir();
  const core = requiredCore(options.core);
  const absolute = path.resolve(cwd, bundlePath);
  let raw;
  try {
    raw = await readFile(absolute);
  } catch (error) {
    if (error?.code === 'ENOENT') {
      throw new Error(`Receipt bundle was not found: ${absolute}`);
    }
    throw error;
  }
  let bundle;
  try {
    // Windows editors often save JSON with a UTF-8 byte order mark.
    // Keep hashing `raw` unchanged so bundleSha256 matches the file bytes on disk.
    bundle = JSON.parse(raw.toString('utf8').replace(/^\uFEFF/, ''));
  } catch {
    throw new Error(`Receipt bundle is invalid JSON: ${absolute}`);
  }
  const bytes = await readBundleImage(bundle, flags.pack, 'cite', {
    cwd,
    homeDir,
    core,
  });
  try {
    core.verifyKnoloReceiptBundleV1(bundle, bytes);
  } catch (error) {
    throw new Error(`${messageOf(error)} Nothing was written.`);
  }
  const reference = bundle?.pack?.reference;
  const answer = {
    version: ANSWER_VERSION,
    bundleSha256: `sha256-${digest(raw)}`,
    pack: {
      byteSha256: bundle.pack.byteSha256,
      stateRoot: bundle.pack.stateRoot,
      ...(typeof reference === 'string' && reference.length > 0
        ? { reference }
        : {}),
    },
  };
  const serialized = `${JSON.stringify(answer, null, 2)}\n`;
  if (flags.out) await writeNewFile(path.resolve(cwd, flags.out), serialized);
  (options.print ?? console.log)(serialized.trimEnd());
  return answer;
}

async function readBundleImage(bundle, spec, action, { cwd, homeDir, core }) {
  const resolved = await resolvePack(spec, cwd, homeDir, action);
  if (
    bundle?.pack?.reference &&
    resolved.reference &&
    bundle.pack.reference !== resolved.reference
  ) {
    throw new Error('Receipt bundle pack reference does not match --pack.');
  }
  let bytes;
  try {
    bytes = await readImage(resolved.filePath);
  } catch (error) {
    if (resolved.reference && error?.code === 'ENOENT') {
      throw new Error(
        `Pack ${resolved.reference} is not in the local cache. Receipt ${action} does not contact a registry.`
      );
    }
    throw error;
  }
  const sha256 = digest(bytes);
  if (resolved.sha256 && resolved.sha256 !== sha256) {
    throw new Error('Image bytes do not match the lockfile pin.');
  }
  if (resolved.stateRoot) {
    let image;
    try {
      image = core.mountKnowledgeImageV5(bytes);
    } catch (error) {
      throw new Error(`Image failed V5 verification: ${messageOf(error)}`);
    }
    if (image.stateRoot !== resolved.stateRoot) {
      throw new Error('Image stateRoot does not match the lockfile pin.');
    }
  }
  return bytes;
}

async function resolvePack(spec, cwd, homeDir, action) {
  const packMatch = PACK_REF.exec(spec);
  if (!packMatch) {
    return {
      filePath: path.resolve(cwd, spec),
      reference: null,
      sha256: null,
      stateRoot: null,
    };
  }
  const reference = spec;
  const name = `${packMatch[1]}/${packMatch[2]}`;
  const version = packMatch[3];
  const lock = await readLock(cwd);
  const entry = lock.packs[name];
  if (!entry?.sha256 || !HEX_64.test(entry.sha256)) {
    throw new Error(
      `Pack ${reference} is not in knolo.lock.json. Receipt ${action} does not contact a registry.`
    );
  }
  if (String(entry.version) !== version) {
    throw new Error(
      `Lockfile pins ${name} at ${entry.version}. Receipt ${action} does not contact a registry.`
    );
  }
  return {
    filePath: cachePath(homeDir, entry.sha256),
    reference,
    sha256: entry.sha256,
    stateRoot: typeof entry.stateRoot === 'string' ? entry.stateRoot : null,
  };
}

function resolveAuditDir(flags, config, cwd) {
  if (flags.auditDir) return path.resolve(cwd, flags.auditDir);
  if (typeof config?.auditDir === 'string' && config.auditDir) {
    return path.resolve(cwd, config.auditDir);
  }
  throw new Error(
    'Pass --audit-dir or --config with auditDir. Nothing was written.'
  );
}

function findMount(config, receipt) {
  const mounts = Array.isArray(config?.mounts) ? config.mounts : [];
  return (
    mounts.find((mount) => mount && mount.id === receipt.imageId) ??
    mounts.find((mount) => mount && mount.sha256 === receipt.byteSha256) ??
    null
  );
}

async function loadPolicy(flags, mount, cwd) {
  const policyPath = flags.policy
    ? path.resolve(cwd, flags.policy)
    : typeof mount?.policyPath === 'string'
      ? path.resolve(cwd, mount.policyPath)
      : null;
  if (!policyPath) {
    throw new Error(
      'Pass --policy or a config mount with policyPath. Nothing was written.'
    );
  }
  const policy = await readJson(policyPath, 'Policy');
  if (!policy || typeof policy !== 'object' || Array.isArray(policy)) {
    throw new Error('Policy must be a JSON object. Nothing was written.');
  }
  return policy;
}

function resolvePrincipal(receipt, flags) {
  if (receipt.version === QUERY_VERSION) {
    const principal = receipt.authorization?.principal;
    if (typeof principal !== 'string' || !principal) {
      throw new Error(
        'Query receipt has no authorization principal. Nothing was written.'
      );
    }
    if (flags.principal && flags.principal !== principal) {
      throw new Error(
        'Query receipt principal does not match --principal. Nothing was written.'
      );
    }
    return principal;
  }
  if (receipt.version === EVIDENCE_VERSION) {
    if (typeof flags.principal !== 'string' || !flags.principal) {
      throw new Error(
        'Evidence export needs --principal. Nothing was written.'
      );
    }
    return flags.principal;
  }
  throw new Error('Unsupported receipt version. Nothing was written.');
}

function redactReceipt(receipt) {
  const copy = { ...receipt };
  delete copy.caller;
  delete copy.recordDigest;
  return copy;
}

function requiredCore(core) {
  if (
    typeof core?.verifyKnoloReceiptBundleV1 !== 'function' ||
    typeof core?.mountKnowledgeImageV5 !== 'function'
  ) {
    throw new Error('Could not load @knolo/core for the receipt check.');
  }
  return core;
}

const FATAL_UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });
const MAX_JSON_BYTES = 32 * 1024 * 1024;

function decodeUtf8OrThrow(bytes, label, filePath) {
  try {
    return FATAL_UTF8_DECODER.decode(bytes);
  } catch {
    throw new Error(`${label} is not valid UTF-8: ${filePath}`);
  }
}

async function readImage(filePath) {
  const metadata = await stat(filePath);
  if (!metadata.isFile()) {
    throw new Error(`Image must be a regular file: ${filePath}`);
  }
  if (metadata.size > MAX_IMAGE_BYTES) {
    throw new Error(`Image is larger than ${MAX_IMAGE_BYTES} bytes.`);
  }
  const bytes = await readFile(filePath);
  if (bytes.byteLength > MAX_IMAGE_BYTES) {
    throw new Error(`Image is larger than ${MAX_IMAGE_BYTES} bytes.`);
  }
  return bytes;
}

async function readJson(filePath, label) {
  let bytes;
  try {
    const metadata = await stat(filePath);
    if (!metadata.isFile()) {
      throw new Error(`${label} must be a regular file: ${filePath}`);
    }
    if (metadata.size > MAX_JSON_BYTES) {
      throw new Error(
        `${label} is larger than ${MAX_JSON_BYTES} bytes: ${filePath}`
      );
    }
    bytes = await readFile(filePath);
  } catch (error) {
    if (error?.code === 'ENOENT')
      throw new Error(`${label} was not found: ${filePath}`);
    throw error;
  }
  const text = decodeUtf8OrThrow(bytes, label, filePath);
  try {
    // Windows editors often save JSON with a UTF-8 byte order mark.
    return JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error(`${label} is invalid JSON: ${filePath}`);
  }
}

async function readLock(cwd) {
  const filePath = path.resolve(cwd, 'knolo.lock.json');
  let bytes;
  try {
    const metadata = await stat(filePath);
    if (!metadata.isFile() || metadata.size > MAX_JSON_BYTES) {
      throw new Error(
        'knolo.lock.json must be a regular file within size limits.'
      );
    }
    bytes = await readFile(filePath);
  } catch (error) {
    if (error?.code === 'ENOENT') return { packs: {} };
    throw error;
  }
  const text = decodeUtf8OrThrow(bytes, 'knolo.lock.json', filePath);
  let value;
  try {
    value = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('knolo.lock.json is invalid JSON.');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('knolo.lock.json must be a JSON object.');
  }
  const packs =
    Object.hasOwn(value, 'packs') &&
    value.packs &&
    typeof value.packs === 'object' &&
    !Array.isArray(value.packs)
      ? value.packs
      : {};
  return { packs };
}

async function writeNewFile(filePath, text, { batch = false } = {}) {
  refuseOverwrite(filePath);
  await mkdir(path.dirname(filePath), { recursive: true, mode: 0o700 });
  const tempPath = path.join(
    path.dirname(filePath),
    `.${path.basename(filePath)}.${process.pid}.${randomUUID()}.next`
  );
  try {
    await writeFile(tempPath, text, { mode: 0o600, flag: 'wx' });
    // Linking a complete same-directory temp file publishes atomically and
    // fails with EEXIST rather than replacing another exporter's output.
    await link(tempPath, filePath);
  } catch (error) {
    if (error?.code === 'EEXIST') throw overwriteError(filePath);
    if (
      error?.syscall === 'link' &&
      ['EPERM', 'EACCES', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS'].includes(
        error.code
      )
    ) {
      const hint = batch
        ? ''
        : ' Alternatively, omit --out to print JSON to stdout.';
      throw new Error(
        `Cannot publish ${filePath} (${error.code}). Choose a directory that permits hard links.${hint}`,
        { cause: error }
      );
    }
    throw error;
  } finally {
    await unlink(tempPath).catch(() => {});
  }
}

function refuseOverwrite(filePath) {
  if (existsSync(filePath)) throw overwriteError(filePath);
}

function overwriteError(filePath) {
  return new Error(
    `Refusing to overwrite ${filePath}. Choose a new --out path. Nothing was written.`
  );
}

function parseFlags(args) {
  const positional = [];
  const flags = { redact: false, all: false };
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--redact') {
      flags.redact = true;
      continue;
    }
    if (arg === '--all') {
      flags.all = true;
      continue;
    }
    if (
      arg === '--audit-dir' ||
      arg === '--config' ||
      arg === '--policy' ||
      arg === '--out' ||
      arg === '--out-dir' ||
      arg === '--pack-ref' ||
      arg === '--principal' ||
      arg === '--pack'
    ) {
      const value = args[index + 1];
      if (!value || value.startsWith('--'))
        throw new Error(`${arg} requires a value.`);
      index += 1;
      if (arg === '--audit-dir') flags.auditDir = value;
      else if (arg === '--out-dir') flags.outDir = value;
      else if (arg === '--pack-ref') flags.packRef = value;
      else flags[arg.slice(2)] = value;
      continue;
    }
    if (arg.startsWith('--')) throw new Error(`Unknown option ${arg}.`);
    positional.push(arg);
  }
  return { positional, flags };
}

function digest(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function messageOf(error) {
  return error instanceof Error ? error.message : String(error);
}
