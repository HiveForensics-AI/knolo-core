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
const ANSWER_VERSION_V2 = 'knolo-verified-answer-v2';
const QUERY_ID = /^qr_[a-f0-9]{24}$/;
const EVIDENCE_ID = /^er_[a-f0-9]{24}$/;
const PACK_REF = /^([a-z0-9-]+)\/([a-z0-9-]+)@([^@\s]+)$/;
const HEX_64 = /^[a-f0-9]{64}$/;

export async function runReceiptCli(args, options = {}) {
  const action = args[0];
  if (action === 'export') return exportReceipt(args.slice(1), options);
  if (action === 'verify') return verifyBundle(args.slice(1), options);
  if (action === 'cite') return citeBundle(args.slice(1), options);
  if (action === 'journal') {
    const { runReceiptJournalCli } = await import('./receipt-journal.mjs');
    return runReceiptJournalCli(args.slice(1), options);
  }
  if (action === 'report') {
    const { runReceiptReportCli } = await import('./receipt-report.mjs');
    return runReceiptReportCli(args.slice(1), options);
  }
  throw new Error(usage());
}

function usage() {
  return `Usage: knolo receipt export <receipt-id> [--audit-dir <dir> | --config <knolo-mcp.json>] [--policy <policy.json>] [--out <file>] [--pack-ref <publisher/slug@version>] [--principal <id>] [--redact]
       knolo receipt export --all [--audit-dir <dir> | --config <knolo-mcp.json>] [--policy <policy.json>] --out <dir> [--pack-ref <publisher/slug@version>] [--principal <id>] [--redact]
       knolo receipt verify <bundle.json> --pack <image | publisher/slug@version> [--strict]
       knolo receipt cite <bundle.json> --pack <image | publisher/slug@version> [--out <file>] [--strict]
       knolo receipt cite <bundle.json> --pack <image | publisher/slug@version> --answer <file> [--receipt <bundle.json>] [--cortex-answer <file>] [--journal-seq <n>] [--out <file>]
       knolo receipt cite --verify-answer <verified-answer.json> --answer <file> --pack <image | publisher/slug@version> [--receipt <bundle.json>]
       knolo receipt journal verify|migrate|prune|checkpoint [--audit-dir <dir> | --config <knolo-mcp.json>]
       knolo receipt report --from <export-dir> --pack <image | publisher/slug@version> --out <report.html> [--previous <export-dir>] [--title <text>]
       knolo receipt report verify --report <report.html> --from <export-dir> --pack <image | publisher/slug@version>

Exports a portable bundle for an openclaw-knolo-query-v1 or knolo-mcp-evidence-receipt-v1 record.
With --all, walks auditDir, exports qualifying query receipts to --out <dir>, and writes manifest.json.
Verify checks that bundle against a local image file or a lockfile cache entry.
cite prints a knolo-verified-answer-v1 object after that check succeeds.
With --answer, cite writes knolo-verified-answer-v2, which also covers the answer digest and receipt ids.
A publisher/slug@version pack is read from knolo.lock.json, including history, and the local cache.
Receipt verify does not contact a registry. The image is not rebuilt.
A receipt is an integrity check. It does not mean a claim is proven.
--redact omits the caller. New receipts keep a salted caller commitment and the record digest. Legacy redacted bundles are marked legacy-redacted. --strict rejects those legacy bundles. It does not remove the query text.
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
  const report = core.verifyKnoloReceiptBundleV1(bundle, bytes, {
    strict: Boolean(flags.strict),
  });
  (options.print ?? console.log)(JSON.stringify(report, null, 2));
  return report;
}

async function citeBundle(args, options) {
  const { positional, flags } = parseFlags(args);
  if (flags.verifyAnswer) {
    return verifyAnswerRecord(flags, options);
  }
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
  const loaded = await loadAndVerifyBundle(bundlePath, flags.pack, {
    cwd,
    homeDir,
    core,
    strict: Boolean(flags.strict),
  });
  if (!flags.answer && !flags.answerText) {
    const reference = loaded.bundle?.pack?.reference;
    const answer = {
      version: ANSWER_VERSION,
      bundleSha256: `sha256-${digest(loaded.raw)}`,
      pack: {
        byteSha256: loaded.bundle.pack.byteSha256,
        stateRoot: loaded.bundle.pack.stateRoot,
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
  const extra = [];
  for (const extraPath of flags.receipts) {
    extra.push(
      await loadAndVerifyBundle(extraPath, flags.pack, { cwd, homeDir, core })
    );
  }
  const bundles = [loaded, ...extra];
  const answerText = await readAnswerText(flags, cwd);
  const answer = {
    version: ANSWER_VERSION_V2,
    bundleSha256: `sha256-${digest(loaded.raw)}`,
    pack: packPointer(loaded.bundle),
    bundles: bundles.map((item) => ({
      bundleSha256: `sha256-${digest(item.raw)}`,
      pack: packPointer(item.bundle),
    })),
    answerSha256: `sha256-${digest(Buffer.from(normalizeAnswerText(answerText), 'utf8'))}`,
    receipts: bundles.map((item) => receiptPointer(item.bundle)),
  };
  if (flags.cortexAnswer) {
    answer.answerRoot = await cortexAnswerRootFromFile(
      path.resolve(cwd, flags.cortexAnswer),
      answerText
    );
  }
  if (flags.journalSeq !== undefined) {
    const seq = Number(flags.journalSeq);
    if (!Number.isInteger(seq) || seq < 0) {
      throw new Error('--journal-seq must be a non-negative integer.');
    }
    answer.journalSeq = seq;
  }
  const serialized = `${JSON.stringify(answer, null, 2)}\n`;
  if (flags.out) await writeNewFile(path.resolve(cwd, flags.out), serialized);
  (options.print ?? console.log)(serialized.trimEnd());
  return answer;
}

async function verifyAnswerRecord(flags, options) {
  if (!flags.pack) throw new Error(usage());
  if (/^https?:\/\//i.test(flags.pack)) {
    throw new Error('Receipt cite does not contact a registry.');
  }
  const cwd = options.cwd ?? process.cwd();
  const homeDir = options.homeDir ?? homedir();
  const core = requiredCore(options.core);
  const record = await readJson(
    path.resolve(cwd, flags.verifyAnswer),
    'Verified answer'
  );
  if (record?.version === ANSWER_VERSION) {
    if (!flags.receipts[0] && !flags.bundle) {
      throw new Error(
        'v1 verify needs the original bundle via --receipt. Nothing was written.'
      );
    }
    const bundlePath = flags.receipts[0] ?? flags.bundle;
    const loaded = await loadAndVerifyBundle(bundlePath, flags.pack, {
      cwd,
      homeDir,
      core,
    });
    if (record.bundleSha256 !== `sha256-${digest(loaded.raw)}`) {
      throw new Error('Verified answer bundle digest does not match.');
    }
    (options.print ?? console.log)(
      JSON.stringify({ ok: true, version: ANSWER_VERSION })
    );
    return { ok: true, version: ANSWER_VERSION };
  }
  if (record?.version !== ANSWER_VERSION_V2) {
    throw new Error('Verified answer version is unsupported.');
  }
  if (!flags.answer && !flags.answerText) {
    throw new Error('v2 verify requires --answer or --answer-text.');
  }
  const bundlePaths = flags.receipts.length
    ? flags.receipts
    : flags.bundle
      ? [flags.bundle]
      : [];
  if (!bundlePaths.length) {
    throw new Error('v2 verify needs --receipt for each referenced bundle.');
  }
  const loaded = [];
  for (const bundlePath of bundlePaths) {
    loaded.push(
      await loadAndVerifyBundle(bundlePath, flags.pack, { cwd, homeDir, core })
    );
  }
  const answerText = await readAnswerText(flags, cwd);
  const expectedAnswer = `sha256-${digest(Buffer.from(normalizeAnswerText(answerText), 'utf8'))}`;
  if (record.answerSha256 !== expectedAnswer) {
    throw new Error('Answer digest does not match.');
  }
  if (
    !Array.isArray(record.receipts) ||
    record.receipts.length !== loaded.length
  ) {
    throw new Error(
      'Verified answer receipt list does not match the supplied bundles.'
    );
  }
  for (const [index, item] of loaded.entries()) {
    const pointer = receiptPointer(item.bundle);
    const recorded = record.receipts[index];
    if (
      recorded?.receiptId !== pointer.receiptId ||
      recorded?.receiptSha256 !== pointer.receiptSha256
    ) {
      throw new Error('Verified answer receipt digest does not match.');
    }
    const bundleSha = `sha256-${digest(item.raw)}`;
    if (index === 0 && record.bundleSha256 !== bundleSha) {
      throw new Error('Verified answer bundle digest does not match.');
    }
    if (
      Array.isArray(record.bundles) &&
      record.bundles[index]?.bundleSha256 !== bundleSha
    ) {
      throw new Error('Verified answer bundle digest does not match.');
    }
  }
  if (record.answerRoot) {
    if (!flags.cortexAnswer) {
      throw new Error('This v2 record has answerRoot. Pass --cortex-answer.');
    }
    const root = await cortexAnswerRootFromFile(
      path.resolve(cwd, flags.cortexAnswer),
      answerText
    );
    if (root !== record.answerRoot) {
      throw new Error('answerRoot does not match cortexAnswerRoot.');
    }
  }
  (options.print ?? console.log)(
    JSON.stringify({ ok: true, version: ANSWER_VERSION_V2 })
  );
  return { ok: true, version: ANSWER_VERSION_V2 };
}

async function loadAndVerifyBundle(
  bundlePath,
  pack,
  { cwd, homeDir, core, strict }
) {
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
    bundle = JSON.parse(raw.toString('utf8').replace(/^\uFEFF/, ''));
  } catch {
    throw new Error(`Receipt bundle is invalid JSON: ${absolute}`);
  }
  const bytes = await readBundleImage(bundle, pack, 'cite', {
    cwd,
    homeDir,
    core,
  });
  try {
    core.verifyKnoloReceiptBundleV1(bundle, bytes, { strict: Boolean(strict) });
  } catch (error) {
    throw new Error(`${messageOf(error)} Nothing was written.`);
  }
  return { raw, bundle };
}

function packPointer(bundle) {
  const reference = bundle?.pack?.reference;
  return {
    byteSha256: bundle.pack.byteSha256,
    stateRoot: bundle.pack.stateRoot,
    ...(typeof reference === 'string' && reference.length > 0
      ? { reference }
      : {}),
  };
}

function receiptPointer(bundle) {
  const receipt = bundle?.receipt;
  const receiptId = receipt?.receiptId;
  if (typeof receiptId !== 'string' || !receiptId) {
    throw new Error('Receipt bundle has no receiptId. Nothing was written.');
  }
  const receiptSha256 =
    typeof receipt.recordDigest === 'string' && receipt.recordDigest
      ? receipt.recordDigest.replace(/^sha256-/, '')
      : digest(Buffer.from(JSON.stringify(receipt), 'utf8'));
  return { receiptId, receiptSha256 };
}

function normalizeAnswerText(text) {
  return String(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

async function readAnswerText(flags, cwd) {
  if (typeof flags.answerText === 'string') return flags.answerText;
  const bytes = await readFile(path.resolve(cwd, flags.answer));
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

async function cortexAnswerRootFromFile(filePath, answerText) {
  const cortex = await import('@knolo/core/cortex');
  if (typeof cortex.cortexAnswerRoot !== 'function') {
    throw new Error('Could not load cortexAnswerRoot.');
  }
  const input = await readJson(filePath, 'Cortex answer');
  // cortex ask writes a full trace. Its validator recomputes the roots
  // before returning the answer, so we never use an unchecked saved root.
  const trace =
    input?.format === cortex.CORTEX_TRACE_FORMAT
      ? cortex.validateCortexTrace(input)
      : null;
  const answer = trace?.answer ?? input;
  if (typeof answer?.text !== 'string') {
    throw new Error('Expected a Cortex answer or the trace from cortex ask.');
  }
  if (normalizeAnswerText(answer.text) !== normalizeAnswerText(answerText)) {
    throw new Error('Cortex answer text does not match --answer.');
  }
  return trace ? trace.receipt.answerRoot : cortex.cortexAnswerRoot(answer);
}

async function readBundleImage(bundle, spec, action, { cwd, homeDir, core }) {
  const resolved = await resolvePack(
    spec,
    cwd,
    homeDir,
    action,
    bundle?.pack?.byteSha256
  );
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

async function resolvePack(spec, cwd, homeDir, action, byteSha256) {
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
  // A forced replacement can keep the version but change the image bytes.
  let pin = entry;
  if (String(entry.version) !== version || entry.sha256 !== byteSha256) {
    const history = Array.isArray(entry.history) ? entry.history : [];
    pin = history.findLast(
      (item) =>
        item && String(item.version) === version && item.sha256 === byteSha256
    );
    if (!pin?.sha256 || !HEX_64.test(pin.sha256)) {
      throw new Error(
        `Receipt digest does not match a lockfile pin for ${reference}. Receipt ${action} does not contact a registry.`
      );
    }
  }
  return {
    filePath: cachePath(homeDir, pin.sha256),
    reference,
    sha256: pin.sha256,
    stateRoot: typeof pin.stateRoot === 'string' ? pin.stateRoot : null,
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
  if (copy.callerCommitment) {
    delete copy.callerSalt;
  } else {
    delete copy.recordDigest;
  }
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
  const flags = { redact: false, all: false, strict: false, receipts: [] };
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--redact') {
      flags.redact = true;
      continue;
    }
    if (arg === '--strict') {
      flags.strict = true;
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
      arg === '--pack' ||
      arg === '--answer' ||
      arg === '--answer-text' ||
      arg === '--receipt' ||
      arg === '--verify-answer' ||
      arg === '--cortex-answer' ||
      arg === '--journal-seq' ||
      arg === '--bundle'
    ) {
      const value = args[index + 1];
      if (!value || value.startsWith('--'))
        throw new Error(`${arg} requires a value.`);
      index += 1;
      if (arg === '--audit-dir') flags.auditDir = value;
      else if (arg === '--out-dir') flags.outDir = value;
      else if (arg === '--pack-ref') flags.packRef = value;
      else if (arg === '--answer-text') flags.answerText = value;
      else if (arg === '--receipt') flags.receipts.push(value);
      else if (arg === '--verify-answer') flags.verifyAnswer = value;
      else if (arg === '--cortex-answer') flags.cortexAnswer = value;
      else if (arg === '--journal-seq') flags.journalSeq = value;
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
