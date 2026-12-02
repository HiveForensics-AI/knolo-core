import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { cachePath } from './registry/lockfile.mjs';
import { loadCoreModule } from './load-core.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RECEIPT_ID = /^qr_[a-f0-9]{24}$/u;

function parseArgs(args, command) {
  const positional = [];
  const flags = {};
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--redact-caller') {
      flags.redactCaller = true;
      continue;
    }
    if (['--config', '--out', '--reference', '--pack'].includes(arg)) {
      const value = args[index + 1];
      if (!value || value.startsWith('--')) {
        throw new Error(`${arg} requires a value.`);
      }
      flags[arg.slice(2)] = value;
      index += 1;
      continue;
    }
    if (arg.startsWith('--'))
      throw new Error(`Unknown flag for receipt ${command}: ${arg}`);
    positional.push(arg);
  }
  return { positional, flags };
}

async function loadCore() {
  return loadCoreModule(
    [path.resolve(__dirname, '../../core/dist/index.js'), '@knolo/core'],
    (module) => typeof module.verifyKnowledgeQueryReceiptBundleV1 === 'function'
  );
}

function readJson(filePath, description) {
  try {
    return JSON.parse(readFileSync(filePath, 'utf8'));
  } catch (error) {
    throw new Error(
      `Could not read ${description}: ${error instanceof Error ? error.message : 'invalid JSON'}`
    );
  }
}

function resolvePackInput(value, bundle) {
  const localPath = path.resolve(process.cwd(), value);
  if (existsSync(localPath)) return localPath;

  const digestReference = /^sha256:([a-f0-9]{64})$/u.exec(value);
  let sha256;
  let stateRoot;
  if (digestReference) {
    sha256 = digestReference[1];
  } else {
    const packReference = /^([a-z0-9-]+)\/([a-z0-9-]+)@([^@\s]+)$/u.exec(value);
    if (!packReference) {
      throw new Error(
        '--pack must be a local image path, sha256:<64-hex>, or publisher/slug@version reference.'
      );
    }
    const name = `${packReference[1]}/${packReference[2]}`;
    const lock = readJson(
      path.resolve(process.cwd(), 'knolo.lock.json'),
      'Knolo lockfile'
    );
    if (!lock || typeof lock !== 'object' || Array.isArray(lock)) {
      throw new Error('Knolo lockfile contents are invalid.');
    }
    const entry =
      lock.packs && typeof lock.packs === 'object' && !Array.isArray(lock.packs)
        ? lock.packs[name]
        : undefined;
    if (!entry || String(entry.version) !== packReference[3]) {
      throw new Error(
        `Pack reference ${value} is not pinned in knolo.lock.json.`
      );
    }
    sha256 = entry.sha256;
    stateRoot = entry.stateRoot;
  }

  if (!/^[a-f0-9]{64}$/u.test(sha256 ?? '')) {
    throw new Error('Pack reference has an invalid SHA-256 pin.');
  }
  if (sha256 !== bundle.pack.byteSha256) {
    throw new Error(
      'Pack reference byte digest does not match the receipt bundle.'
    );
  }
  if (stateRoot && stateRoot !== bundle.pack.stateRoot) {
    throw new Error(
      'Pack reference stateRoot does not match the receipt bundle.'
    );
  }
  const cachedPath = cachePath(homedir(), sha256);
  if (!existsSync(cachedPath)) {
    throw new Error(
      'Pack reference is not in the local cache. Run knolo add first or pass the local image path.'
    );
  }
  return cachedPath;
}

const RECEIPT_USAGE = `Usage: knolo receipt <export|verify> [options]

  knolo receipt export <receipt-id> [--config <knolo-mcp.json>] [--out <bundle.json>] [--reference <publisher/slug@version>] [--redact-caller]
  knolo receipt verify <bundle.json> --pack <image|reference>

Verification is offline and uses the pinned image bytes. A caller-redacted bundle cannot verify the original recordDigest.`;

export async function runReceiptCli(args) {
  if (args.length === 0 || args[0] === '--help' || args[0] === '-h') {
    console.log(RECEIPT_USAGE);
    return;
  }
  const command = args[0];
  if (command !== 'export' && command !== 'verify') {
    throw new Error(
      'Usage: knolo receipt <export|verify> [options]. Run "knolo receipt --help" for details.'
    );
  }
  const { positional, flags } = parseArgs(args.slice(1), command);
  if (positional.length !== 1) {
    throw new Error(
      command === 'export'
        ? 'Usage: knolo receipt export <receipt-id> [--config <knolo-mcp.json>] [--out <bundle.json>] [--reference <publisher/slug@version>] [--redact-caller]'
        : 'Usage: knolo receipt verify <bundle.json> --pack <image|reference>'
    );
  }
  if (command === 'export' && flags.pack)
    throw new Error('--pack is only valid with receipt verify.');
  if (
    command === 'verify' &&
    (flags.config || flags.out || flags.reference || flags.redactCaller)
  ) {
    throw new Error('Only --pack is valid with receipt verify.');
  }
  const core = await loadCore();

  if (command === 'export') {
    const receiptId = positional[0];
    if (!receiptId || !RECEIPT_ID.test(receiptId)) {
      throw new Error(
        'Usage: knolo receipt export <receipt-id> [--config <knolo-mcp.json>] [--out <bundle.json>] [--reference <publisher/slug@version>] [--redact-caller]'
      );
    }
    const configPath = path.resolve(
      process.cwd(),
      flags.config || 'knolo-mcp.json'
    );
    const config = readJson(configPath, 'Knolo MCP config');
    if (
      typeof config.auditDir !== 'string' ||
      !path.isAbsolute(config.auditDir) ||
      !Array.isArray(config.mounts)
    ) {
      throw new Error(
        'Knolo MCP config must contain an absolute auditDir and mounts array.'
      );
    }
    const receipt = readJson(
      path.join(config.auditDir, `${receiptId}.json`),
      'query receipt'
    );
    if (
      receipt.version !== 'openclaw-knolo-query-v1' ||
      receipt.receiptId !== receiptId
    ) {
      throw new Error(
        'The selected audit record is not the requested V5 query receipt.'
      );
    }
    const mount = config.mounts.find(
      (candidate) => candidate.id === receipt.imageId
    );
    if (!mount)
      throw new Error('The receipt image is not present in the MCP config.');
    if (
      mount.sha256 !== receipt.byteSha256 ||
      mount.stateRoot !== receipt.stateRoot ||
      typeof mount.path !== 'string' ||
      typeof mount.policyPath !== 'string' ||
      !path.isAbsolute(mount.path) ||
      !path.isAbsolute(mount.policyPath)
    ) {
      throw new Error('The configured image pins do not match the receipt.');
    }
    const imagePath = path.resolve(mount.path);
    const policyPath = path.resolve(mount.policyPath);
    if (!existsSync(imagePath) || !existsSync(policyPath)) {
      throw new Error('The pinned image or policy file is unavailable.');
    }
    const imageBytes = Uint8Array.from(readFileSync(imagePath));
    const policy = readJson(policyPath, 'mount policy');
    const portableRecord = { ...receipt };
    const redaction = flags.redactCaller ? { caller: 'omitted' } : undefined;
    if (flags.redactCaller) delete portableRecord.caller;
    const bundle = {
      version: 1,
      type: 'openclaw-knolo-query-v1',
      receipt: portableRecord,
      pack: {
        byteSha256: receipt.byteSha256,
        stateRoot: receipt.stateRoot,
        ...(flags.reference ? { reference: flags.reference } : {}),
      },
      principal: mount.principal,
      policy,
      ...(redaction ? { redaction } : {}),
    };
    const verification = core.verifyKnowledgeQueryReceiptBundleV1(
      bundle,
      imageBytes
    );
    const outputPath = path.resolve(
      process.cwd(),
      flags.out || `${receiptId}.bundle.json`
    );
    mkdirSync(path.dirname(outputPath), { recursive: true });
    writeFileSync(outputPath, `${JSON.stringify(bundle, null, 2)}\n`, {
      flag: 'wx',
      mode: 0o600,
    });
    console.log(
      JSON.stringify(
        {
          exported: true,
          output: path.relative(process.cwd(), outputPath),
          receiptId,
          redacted: verification.redacted,
          recordDigestVerified: verification.recordDigestVerified,
          byteSha256: verification.byteSha256,
          stateRoot: verification.stateRoot,
        },
        null,
        2
      )
    );
    return;
  }

  const bundlePath = positional[0];
  if (!bundlePath || !flags.pack) {
    throw new Error(
      'Usage: knolo receipt verify <bundle.json> --pack <image|reference>'
    );
  }
  const bundle = readJson(
    path.resolve(process.cwd(), bundlePath),
    'receipt bundle'
  );
  const imagePath = resolvePackInput(flags.pack, bundle);
  const imageBytes = Uint8Array.from(readFileSync(imagePath));
  const result = core.verifyKnowledgeQueryReceiptBundleV1(bundle, imageBytes);
  console.log(JSON.stringify(result, null, 2));
}
