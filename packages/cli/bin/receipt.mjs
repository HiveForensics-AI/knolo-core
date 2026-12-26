import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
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
const DIFF_VERSION = 'knolo-receipt-diff-v1';
const QUERY_ID = /^qr_[a-f0-9]{24}$/;
const EVIDENCE_ID = /^er_[a-f0-9]{24}$/;
const PACK_REF = /^([a-z0-9-]+)\/([a-z0-9-]+)@([^@\s]+)$/;
const HEX_64 = /^[a-f0-9]{64}$/;

export async function runReceiptCli(args, options = {}) {
  const action = args[0];
  if (action === 'export') return exportReceipt(args.slice(1), options);
  if (action === 'verify') return verifyBundle(args.slice(1), options);
  if (action === 'cite') return citeBundle(args.slice(1), options);
  if (action === 'diff') return diffBundles(args.slice(1), options);
  throw new Error(usage());
}

function usage() {
  return `Usage: knolo receipt export <receipt-id> [--audit-dir <dir> | --config <knolo-mcp.json>] [--policy <policy.json>] [--out <file>] [--pack-ref <publisher/slug@version>] [--principal <id>] [--redact]
       knolo receipt export --all [--audit-dir <dir> | --config <knolo-mcp.json>] [--policy <policy.json>] --out <dir> [--pack-ref <publisher/slug@version>] [--principal <id>] [--redact]
       knolo receipt verify <bundle.json> --pack <image | publisher/slug@version>
       knolo receipt cite <bundle.json> --pack <image | publisher/slug@version> [--out <file>]
       knolo receipt diff <bundle-a.json> <bundle-b.json> [--json]

Exports a portable bundle for an openclaw-knolo-query-v1 or knolo-mcp-evidence-receipt-v1 record.
diff compares two bundles field by field. It reads files only: it does not verify an image, and it does not contact a registry.
With --all, walks auditDir, exports qualifying query receipts to --out <dir>, and writes manifest.json.
Verify checks that bundle against a local image file or a lockfile cache entry.
cite prints a knolo-verified-answer-v1 object after that check succeeds.
A publisher/slug@version pack is read from knolo.lock.json and the local cache.
Receipt verify does not contact a registry. The image is not rebuilt.
A receipt is an integrity check. It does not mean a claim is proven.
--redact omits the caller. It does not remove the query text.
Evidence verify checks the record digest and the image pins. It does not replay the tool.`;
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

async function diffBundles(args, options) {
  const { positional, flags } = parseFlags(args);
  if (positional.length !== 2) throw new Error(usage());
  const cwd = options.cwd ?? process.cwd();
  const print = options.print ?? console.log;
  const [leftArg, rightArg] = positional;
  const left = await readBundleForDiff(path.resolve(cwd, leftArg));
  const right = await readBundleForDiff(path.resolve(cwd, rightArg));
  const changes = compareBundles(left, right);
  const report = {
    version: DIFF_VERSION,
    identical: changes.length === 0,
    left: leftArg,
    right: rightArg,
    changes,
  };
  if (flags.json) print(JSON.stringify(report, null, 2));
  else print(renderDiff(report));
  return report;
}

async function readBundleForDiff(absolute) {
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
    bundle = JSON.parse(raw.toString('utf8').replace(/^\uFEFF/, ''));
  } catch {
    throw new Error(`Receipt bundle is invalid JSON: ${absolute}`);
  }
  assertBundleForDiff(bundle, absolute);
  return bundle;
}

function assertBundleForDiff(bundle, absolute) {
  const isObject = (value) =>
    typeof value === 'object' && value !== null && !Array.isArray(value);
  const ok =
    isObject(bundle) &&
    bundle.version === BUNDLE_VERSION &&
    (bundle.type === QUERY_VERSION || bundle.type === EVIDENCE_VERSION) &&
    isObject(bundle.pack) &&
    typeof bundle.pack.byteSha256 === 'string' &&
    HEX_64.test(bundle.pack.byteSha256) &&
    typeof bundle.pack.stateRoot === 'string' &&
    typeof bundle.principal === 'string' &&
    bundle.principal.length > 0 &&
    isObject(bundle.policy) &&
    (bundle.redacted === null ||
      (isObject(bundle.redacted) && bundle.redacted.caller === true)) &&
    isObject(bundle.receipt);
  if (!ok) throw new Error(`Not a ${BUNDLE_VERSION} file: ${absolute}`);
}

function compareBundles(left, right) {
  const changes = [];
  const record = (field, before, after) => {
    if (stableText(before) === stableText(after)) return;
    changes.push({ field, before, after });
  };
  record('type', left.type, right.type);
  record('pack.byteSha256', left.pack.byteSha256, right.pack.byteSha256);
  record('pack.stateRoot', left.pack.stateRoot, right.pack.stateRoot);
  record(
    'pack.reference',
    left.pack.reference ?? null,
    right.pack.reference ?? null
  );
  record('principal', left.principal, right.principal);
  record('policy', left.policy, right.policy);
  record(
    'redacted.caller',
    Boolean(left.redacted?.caller),
    Boolean(right.redacted?.caller)
  );
  record('receipt.query', queryText(left), queryText(right));
  record('receipt.plan', planOf(left), planOf(right));
  record('receipt.authorization.decision', decisionOf(left), decisionOf(right));
  record(
    'receipt.allowedHits',
    hitIds(left, 'allowedHits'),
    hitIds(right, 'allowedHits')
  );
  record(
    'receipt.deniedHits',
    hitIds(left, 'deniedHits'),
    hitIds(right, 'deniedHits')
  );
  record('receipt.returned', returnedSpans(left), returnedSpans(right));
  record('receipt.recordDigest', recordDigestOf(left), recordDigestOf(right));
  return changes;
}

function stableText(value) {
  return JSON.stringify(sortKeys(value));
}

function sortKeys(value) {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === 'object') {
    const sorted = {};
    for (const key of Object.keys(value).sort()) {
      sorted[key] = sortKeys(value[key]);
    }
    return sorted;
  }
  return value;
}

function queryText(bundle) {
  return typeof bundle.receipt.query === 'string' ? bundle.receipt.query : null;
}

function planOf(bundle) {
  return bundle.receipt.queryResult?.plan ?? null;
}

function decisionOf(bundle) {
  return bundle.receipt.authorization?.decision ?? null;
}

function hitIds(bundle, key) {
  const hits = bundle.receipt.authorization?.[key];
  if (!Array.isArray(hits)) return null;
  return hits.map((hit) => `${hit?.kind ?? ''}:${hit?.objectId ?? ''}`).sort();
}

function returnedSpans(bundle) {
  const spans = bundle.receipt.returned;
  if (!Array.isArray(spans)) return null;
  return spans
    .map(
      (span) =>
        `${span?.objectId ?? ''}:${span?.start ?? ''}-${span?.end ?? ''}`
    )
    .sort();
}

function recordDigestOf(bundle) {
  return bundle.receipt.recordDigest ?? null;
}

function renderDiff(report) {
  const lines = [`left:  ${report.left}`, `right: ${report.right}`];
  if (report.identical) {
    lines.push('identical: yes');
    lines.push('Same type, pack pin, principal, policy, query and hits.');
    return lines.join('\n');
  }
  const count = report.changes.length;
  lines.push(`identical: no (${count} field${count === 1 ? '' : 's'} differ)`);
  for (const change of report.changes) {
    lines.push(
      `${change.field}: ${showValue(change.before)} -> ${showValue(change.after)}`
    );
  }
  return lines.join('\n');
}

function showValue(value) {
  if (value === null || value === undefined) return 'absent';
  if (typeof value === 'string') return value.length > 0 ? value : 'empty';
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (Array.isArray(value) && value.every((item) => typeof item === 'string')) {
    if (value.length === 0) return '[0]';
    const shown = value.slice(0, 3).join(', ');
    const rest = value.length - 3;
    return `[${value.length}] ${shown}${rest > 0 ? `, +${rest} more` : ''}`;
  }
  return JSON.stringify(value);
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
  const flags = { redact: false, all: false, json: false };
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
    if (arg === '--json') {
      flags.json = true;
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
