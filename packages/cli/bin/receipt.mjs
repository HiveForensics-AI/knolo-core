import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { cachePath } from './registry/lockfile.mjs';

const MAX_IMAGE_BYTES = 512 * 1024 * 1024;
const QUERY_VERSION = 'openclaw-knolo-query-v1';
const EVIDENCE_VERSION = 'knolo-mcp-evidence-receipt-v1';
const BUNDLE_VERSION = 'knolo-receipt-bundle-v1';
const MANIFEST_VERSION = 'knolo-receipt-bundle-manifest-v1';
const ANSWER_VERSION = 'knolo-verified-answer-v1';
const QUERY_ID = /^qr_[a-f0-9]{24}$/;
const EVIDENCE_ID = /^er_[a-f0-9]{24}$/;
const PACK_REF = /^([a-z0-9-]+)\/([a-z0-9-]+)@([^@\s]+)$/;
const HEX_64 = /^[a-f0-9]{64}$/;

export async function runReceiptCli(args, options = {}) {
  const action = args[0];
  if (action === 'export') return exportReceipt(args.slice(1), options);
  if (action === 'export-batch') return exportBatch(args.slice(1), options);
  if (action === 'verify') return verifyBundle(args.slice(1), options);
  if (action === 'cite') return citeBundle(args.slice(1), options);
  throw new Error(usage());
}

function usage() {
  return `Usage: knolo receipt export <receipt-id> [--audit-dir <dir> | --config <knolo-mcp.json>] [--policy <policy.json>] [--out <file>] [--pack-ref <publisher/slug@version>] [--principal <id>] [--redact]
       knolo receipt export-batch --out-dir <dir> [--audit-dir <dir> | --config <knolo-mcp.json>] [--policy <policy.json>] [--pack-ref <publisher/slug@version>] [--principal <id>] [--redact]
       knolo receipt verify <bundle.json> --pack <image | publisher/slug@version>
       knolo receipt cite <bundle.json> --pack <image | publisher/slug@version> [--out <file>]

Exports a portable bundle for an openclaw-knolo-query-v1 or knolo-mcp-evidence-receipt-v1 record.
export-batch walks an audit dir, exports every receipt record it finds, and writes a manifest.json next to the bundles. Non-receipt files are listed as skipped in the manifest. If any receipt fails to export, nothing is written.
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
  const receiptId = positional[0];
  if (!receiptId || positional.length !== 1) throw new Error(usage());
  if (!QUERY_ID.test(receiptId) && !EVIDENCE_ID.test(receiptId)) {
    throw new Error('Receipt id is invalid. Nothing was written.');
  }
  const cwd = options.cwd ?? process.cwd();
  const core = requiredCore(options.core);
  const config = await loadConfig(flags, cwd);
  const bundle = await buildBundle(receiptId, { flags, config, cwd, core });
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

async function exportBatch(args, options) {
  const { positional, flags } = parseFlags(args);
  if (positional.length !== 0 || !flags.outDir || flags.out) {
    throw new Error(usage());
  }
  const cwd = options.cwd ?? process.cwd();
  const core = requiredCore(options.core);
  const config = await loadConfig(flags, cwd);
  const auditDir = resolveAuditDir(flags, config, cwd);
  let names;
  try {
    names = await readdir(auditDir);
  } catch (error) {
    if (error?.code === 'ENOENT') {
      throw new Error(
        `Audit dir was not found: ${auditDir}. Nothing was written.`
      );
    }
    throw error;
  }
  const skipped = [];
  const receiptIds = [];
  for (const name of names.filter((entry) => entry.endsWith('.json')).sort()) {
    const stem = name.slice(0, -'.json'.length);
    const namedLikeReceipt = QUERY_ID.test(stem) || EVIDENCE_ID.test(stem);
    let record;
    try {
      record = JSON.parse(await readFile(path.join(auditDir, name), 'utf8'));
    } catch {
      if (namedLikeReceipt) {
        throw new Error(
          `Receipt is invalid JSON: ${path.join(auditDir, name)}. Nothing was written.`
        );
      }
      skipped.push({ file: name, reason: 'invalid JSON' });
      continue;
    }
    if (
      !record ||
      typeof record !== 'object' ||
      Array.isArray(record) ||
      (record.version !== QUERY_VERSION && record.version !== EVIDENCE_VERSION)
    ) {
      skipped.push({ file: name, reason: 'not a receipt record' });
      continue;
    }
    if (record.receiptId !== stem) {
      throw new Error(
        'Receipt id does not match the file. Nothing was written.'
      );
    }
    receiptIds.push(record.receiptId);
  }
  // Build every bundle before writing anything, so a failed export
  // leaves the out dir untouched.
  const built = [];
  for (const receiptId of receiptIds) {
    const bundle = await buildBundle(receiptId, { flags, config, cwd, core });
    built.push({ receiptId, bundle });
  }
  const outDir = path.resolve(cwd, flags.outDir);
  const exported = [];
  for (const { receiptId, bundle } of built) {
    const file = `${receiptId}.bundle.json`;
    await writeNewFile(
      path.join(outDir, file),
      `${JSON.stringify(bundle, null, 2)}\n`
    );
    exported.push({
      receiptId,
      type: bundle.type,
      file,
      byteSha256: bundle.pack.byteSha256,
      stateRoot: bundle.pack.stateRoot,
    });
  }
  const manifest = {
    version: MANIFEST_VERSION,
    auditDir,
    redactedCaller: flags.redact,
    exported,
    skipped,
  };
  const manifestPath = path.join(outDir, 'manifest.json');
  await writeNewFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  (options.print ?? console.log)(
    JSON.stringify({
      ok: true,
      action: 'export-batch',
      outDir,
      manifest: manifestPath,
      exported: exported.length,
      skipped: skipped.length,
    })
  );
  return manifest;
}

async function loadConfig(flags, cwd) {
  return flags.config
    ? await readJson(path.resolve(cwd, flags.config), 'knolo-mcp.json')
    : null;
}

async function buildBundle(receiptId, { flags, config, cwd, core }) {
  const auditDir = resolveAuditDir(flags, config, cwd);
  const receiptPath = path.join(auditDir, `${receiptId}.json`);
  const receipt = await readJson(receiptPath, 'Receipt');
  if (!receipt || typeof receipt !== 'object' || Array.isArray(receipt)) {
    throw new Error('Receipt must be a JSON object. Nothing was written.');
  }
  if (receipt.receiptId !== receiptId) {
    throw new Error('Receipt id does not match the file. Nothing was written.');
  }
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
    const bytes = await readImage(mount.path);
    if (digest(bytes) !== receipt.byteSha256) {
      throw new Error(
        'Receipt byte digest does not match the mounted image. Nothing was written.'
      );
    }
    try {
      core.verifyKnoloReceiptBundleV1(bundle, bytes);
    } catch (error) {
      throw new Error(`${messageOf(error)} Nothing was written.`);
    }
  }
  return bundle;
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
  const resolved = await resolvePack(flags.pack, cwd, homeDir);
  if (
    bundle?.pack?.reference &&
    resolved.reference &&
    bundle.pack.reference !== resolved.reference
  ) {
    throw new Error('Receipt bundle pack reference does not match --pack.');
  }
  const bytes = await readImage(resolved.filePath);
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
  const raw = await readFile(absolute);
  let bundle;
  try {
    bundle = JSON.parse(raw.toString('utf8'));
  } catch {
    throw new Error(`Receipt bundle is invalid JSON: ${absolute}`);
  }
  const resolved = await resolvePack(flags.pack, cwd, homeDir);
  if (
    bundle?.pack?.reference &&
    resolved.reference &&
    bundle.pack.reference !== resolved.reference
  ) {
    throw new Error('Receipt bundle pack reference does not match --pack.');
  }
  const bytes = await readImage(resolved.filePath);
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

async function resolvePack(spec, cwd, homeDir) {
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
      `Pack ${reference} is not in knolo.lock.json. Receipt verify does not contact a registry.`
    );
  }
  if (String(entry.version) !== version) {
    throw new Error(
      `Lockfile pins ${name} at ${entry.version}. Receipt verify does not contact a registry.`
    );
  }
  const filePath = cachePath(homeDir, entry.sha256);
  try {
    await readFile(filePath);
  } catch (error) {
    if (error?.code === 'ENOENT') {
      throw new Error(
        `Pack ${reference} is not in the local cache. Receipt verify does not contact a registry.`
      );
    }
    throw error;
  }
  return {
    filePath,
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

async function readImage(filePath) {
  const bytes = await readFile(filePath);
  if (bytes.byteLength > MAX_IMAGE_BYTES) {
    throw new Error(`Image is larger than ${MAX_IMAGE_BYTES} bytes.`);
  }
  return bytes;
}

async function readJson(filePath, label) {
  let text;
  try {
    text = await readFile(filePath, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT')
      throw new Error(`${label} was not found: ${filePath}`);
    throw error;
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${label} is invalid JSON: ${filePath}`);
  }
}

async function readLock(cwd) {
  const filePath = path.resolve(cwd, 'knolo.lock.json');
  let text;
  try {
    text = await readFile(filePath, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return { packs: {} };
    throw error;
  }
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error('knolo.lock.json is invalid JSON.');
  }
  const packs =
    value?.packs &&
    typeof value.packs === 'object' &&
    !Array.isArray(value.packs)
      ? value.packs
      : {};
  return { packs };
}

async function writeNewFile(filePath, text) {
  await mkdir(path.dirname(filePath), { recursive: true, mode: 0o700 });
  const tempPath = path.join(
    path.dirname(filePath),
    `.${path.basename(filePath)}.${process.pid}.next`
  );
  try {
    await writeFile(tempPath, text, { mode: 0o600 });
    await rename(tempPath, filePath);
  } catch (error) {
    await unlink(tempPath).catch(() => {});
    throw error;
  }
}

function parseFlags(args) {
  const positional = [];
  const flags = { redact: false };
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--redact') {
      flags.redact = true;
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
