import {
  createHash,
  createPrivateKey,
  createPublicKey,
  sign,
  verify,
} from 'node:crypto';
import {
  appendFile,
  mkdir,
  open,
  readFile,
  readdir,
  stat,
  unlink,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';

export const JOURNAL_VERSION = 'knolo-receipt-journal-v1';
export const CHECKPOINT_VERSION = 'knolo-receipt-journal-checkpoint-v1';
const RECEIPT_FILE_PATTERN = /^(?:qr|er)_[a-f0-9]{24}\.json$/u;
const RECEIPT_ID_PATTERN = /^(?:qr|er)_[a-f0-9]{24}$/u;
const RUN_ID_PATTERN = /^run_[a-f0-9]{24}$/u;
const RUN_ROOT_PATTERN = /^sha256-[a-f0-9]{64}$/u;
const HEX_64 = /^[a-f0-9]{64}$/;
const LOCK_STALE_MS = 30_000;
const LOCK_TIMEOUT_MS = 15_000;

export function journalUsage() {
  return `Usage: knolo receipt journal verify [--audit-dir <dir> | --config <knolo-mcp.json>]
       knolo receipt journal migrate [--audit-dir <dir> | --config <knolo-mcp.json>]
       knolo receipt journal prune [--audit-dir <dir> | --config <knolo-mcp.json>] [--receipt <id>]
       knolo receipt journal checkpoint --key <key.json> [--audit-dir <dir> | --config <knolo-mcp.json>]

verify checks the hash chain, recomputes each receipt digest, and reports pruned receipts.
migrate builds journal.jsonl from existing receipts in file order when no journal exists.
prune deletes archived receipts and appends a journal entry that records the gap.
checkpoint signs the latest seq and entrySha256 with Ed25519. Signing is optional.
The journal proves the receipt history is intact. It does not prove a receipt is true.
recordedAt is local-clock time, not a trusted timestamp.`;
}

export async function runReceiptJournalCli(args, options = {}) {
  const action = args[0];
  const rest = args.slice(1);
  if (action === 'verify') return verifyJournalCommand(rest, options);
  if (action === 'migrate') return migrateJournalCommand(rest, options);
  if (action === 'prune') return pruneJournalCommand(rest, options);
  if (action === 'checkpoint') return checkpointJournalCommand(rest, options);
  throw new Error(journalUsage());
}

async function verifyJournalCommand(args, options) {
  const { flags } = parseJournalFlags(args);
  const auditDir = await resolveJournalAuditDir(flags, options);
  const report = await verifyReceiptJournal(auditDir);
  (options.print ?? console.log)(JSON.stringify(report, null, 2));
  if (!report.ok) {
    const error = new Error(
      report.firstFailure ?? 'Journal verification failed.'
    );
    error.exitCode = 1;
    throw error;
  }
  return report;
}

async function migrateJournalCommand(args, options) {
  const { flags } = parseJournalFlags(args);
  const auditDir = await resolveJournalAuditDir(flags, options);
  const result = await withAuditJournalLock(auditDir, () =>
    migrateJournalFromReceipts(auditDir)
  );
  (options.print ?? console.log)(
    JSON.stringify({ ok: true, action: 'migrate', ...result })
  );
  return result;
}

async function pruneJournalCommand(args, options) {
  const { flags } = parseJournalFlags(args);
  const auditDir = await resolveJournalAuditDir(flags, options);
  const entry = await pruneArchivedReceipts(auditDir, flags.receipts);
  (options.print ?? console.log)(
    JSON.stringify({ ok: true, action: 'prune', entry })
  );
  return entry;
}

async function checkpointJournalCommand(args, options) {
  const { flags } = parseJournalFlags(args);
  if (!flags.key) throw new Error('checkpoint requires --key <key.json>.');
  const auditDir = await resolveJournalAuditDir(flags, options);
  const cwd = options.cwd ?? process.cwd();
  const checkpoint = await checkpointReceiptJournal(
    auditDir,
    path.resolve(cwd, flags.key)
  );
  (options.print ?? console.log)(
    JSON.stringify({ ok: true, action: 'checkpoint', checkpoint })
  );
  return checkpoint;
}

function parseJournalFlags(args) {
  const flags = { receipts: [] };
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (
      arg === '--audit-dir' ||
      arg === '--config' ||
      arg === '--key' ||
      arg === '--receipt'
    ) {
      const value = args[index + 1];
      if (!value || value.startsWith('--'))
        throw new Error(`${arg} requires a value.`);
      index += 1;
      if (arg === '--audit-dir') flags.auditDir = value;
      else if (arg === '--config') flags.config = value;
      else if (arg === '--key') flags.key = value;
      else flags.receipts.push(value);
      continue;
    }
    if (arg.startsWith('--')) throw new Error(`Unknown option ${arg}.`);
    throw new Error(journalUsage());
  }
  return { flags };
}

async function resolveJournalAuditDir(flags, options) {
  const cwd = options.cwd ?? process.cwd();
  if (flags.auditDir) return path.resolve(cwd, flags.auditDir);
  if (flags.config) {
    const config = JSON.parse(
      await readFile(path.resolve(cwd, flags.config), 'utf8')
    );
    if (typeof config?.auditDir === 'string' && config.auditDir) {
      return path.resolve(cwd, config.auditDir);
    }
  }
  throw new Error('Pass --audit-dir or --config with auditDir.');
}

function sha256Hex(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function canonicalizeJson(value) {
  if (Array.isArray(value)) return value.map(canonicalizeJson);
  if (value && typeof value === 'object') {
    const sorted = {};
    for (const key of Object.keys(value).sort()) {
      if (value[key] !== undefined) sorted[key] = canonicalizeJson(value[key]);
    }
    return sorted;
  }
  return value;
}

function canonicalJson(value) {
  return JSON.stringify(canonicalizeJson(value));
}

function hashJournalEntry(entry) {
  return sha256Hex(canonicalJson(entry));
}

async function withAuditJournalLock(auditDir, work) {
  await mkdir(auditDir, { recursive: true, mode: 0o700 });
  const lockPath = path.join(auditDir, '.journal.lock');
  const started = Date.now();
  let handle;
  while (!handle) {
    try {
      handle = await open(lockPath, 'wx', 0o600);
      await handle.writeFile(`${process.pid}\n`);
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error;
      await stealStaleLock(lockPath);
      if (Date.now() - started > LOCK_TIMEOUT_MS) {
        throw new Error('Timed out waiting for the audit journal lock.');
      }
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  }
  try {
    return await work();
  } finally {
    await handle.close().catch(() => {});
    await unlink(lockPath).catch(() => {});
  }
}

async function stealStaleLock(lockPath) {
  try {
    const metadata = await stat(lockPath);
    if (Date.now() - metadata.mtimeMs > LOCK_STALE_MS) await unlink(lockPath);
  } catch {
    // Another writer may have released the lock.
  }
}

async function journalExists(auditDir) {
  try {
    return (await stat(path.join(auditDir, 'journal.jsonl'))).isFile();
  } catch (error) {
    if (error?.code === 'ENOENT') return false;
    throw error;
  }
}

async function readJournalEntries(auditDir) {
  let text;
  try {
    text = await readFile(path.join(auditDir, 'journal.jsonl'), 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return [];
    throw error;
  }
  const entries = [];
  for (const [index, line] of text.split('\n').entries()) {
    if (!line.trim()) continue;
    try {
      entries.push(JSON.parse(line));
    } catch {
      throw new Error(`Journal line ${index + 1} is invalid JSON.`);
    }
  }
  return entries;
}

async function listReceiptFiles(dir) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (error) {
    if (error?.code === 'ENOENT') return [];
    throw error;
  }
  return entries
    .filter((entry) => entry.isFile() && RECEIPT_FILE_PATTERN.test(entry.name))
    .map((entry) => entry.name)
    .sort();
}

async function findReceiptBytes(auditDir, receiptId) {
  try {
    return {
      bytes: await readFile(path.join(auditDir, `${receiptId}.json`)),
      location: 'live',
    };
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
  try {
    return {
      bytes: await readFile(
        path.join(auditDir, 'archive', `${receiptId}.json`)
      ),
      location: 'archive',
    };
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
  return null;
}

async function migrateJournalFromReceipts(auditDir) {
  if (await journalExists(auditDir)) return { migrated: 0 };
  const names = [
    ...(await listReceiptFiles(auditDir)),
    ...(await listReceiptFiles(path.join(auditDir, 'archive'))),
  ].sort();
  let prev = null;
  let seq = 0;
  const lines = [];
  for (const name of names) {
    const receiptId = name.slice(0, -'.json'.length);
    const found = await findReceiptBytes(auditDir, receiptId);
    if (!found) continue;
    const { bytes } = found;
    let recordedAt = new Date().toISOString();
    try {
      const parsed = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''));
      if (parsed && typeof parsed.createdAt === 'string' && parsed.createdAt) {
        recordedAt = parsed.createdAt;
      }
    } catch {
      // Keep the local-clock fallback when the receipt JSON cannot be read.
    }
    const body = {
      version: JOURNAL_VERSION,
      seq,
      kind: 'receipt',
      receiptId,
      receiptSha256: sha256Hex(bytes),
      prevEntrySha256: prev,
      recordedAt,
    };
    const entry = { ...body, entrySha256: hashJournalEntry(body) };
    lines.push(canonicalJson(entry));
    prev = entry.entrySha256;
    seq += 1;
  }
  await writeFile(
    path.join(auditDir, 'journal.jsonl'),
    lines.length ? `${lines.join('\n')}\n` : '',
    { mode: 0o600 }
  );
  return { migrated: lines.length };
}

export async function appendRunJournalEntry(auditDir, input) {
  if (!RUN_ID_PATTERN.test(input.runId)) {
    throw new Error('Journal run id is invalid.');
  }
  if (!RUN_ROOT_PATTERN.test(input.runRoot)) {
    throw new Error('Journal run root is invalid.');
  }
  if (!Array.isArray(input.receiptIds)) {
    throw new Error('Journal run receipt list is invalid.');
  }
  for (const receiptId of input.receiptIds) {
    if (!RECEIPT_ID_PATTERN.test(receiptId)) {
      throw new Error('Journal receipt id is invalid.');
    }
  }
  return withAuditJournalLock(auditDir, async () => {
    if (!(await journalExists(auditDir))) {
      await writeFile(path.join(auditDir, 'journal.jsonl'), '', {
        mode: 0o600,
      });
    }
    const entries = await readJournalEntries(auditDir);
    const last = entries.at(-1);
    const body = {
      version: JOURNAL_VERSION,
      seq: last ? last.seq + 1 : 0,
      kind: 'run',
      runId: input.runId,
      runRoot: input.runRoot,
      receiptIds: [...input.receiptIds],
      prevEntrySha256: last ? last.entrySha256 : null,
      recordedAt: input.recordedAt,
    };
    const entry = { ...body, entrySha256: hashJournalEntry(body) };
    await appendFile(
      path.join(auditDir, 'journal.jsonl'),
      `${canonicalJson(entry)}\n`,
      { mode: 0o600 }
    );
    return entry;
  });
}

async function pruneArchivedReceipts(auditDir, receiptIds) {
  return withAuditJournalLock(auditDir, async () => {
    if (!(await journalExists(auditDir))) {
      await migrateJournalFromReceipts(auditDir);
    }
    const archived = await listReceiptFiles(path.join(auditDir, 'archive'));
    const wanted = receiptIds?.length
      ? receiptIds
      : archived.map((name) => name.slice(0, -'.json'.length));
    if (new Set(wanted).size !== wanted.length) {
      throw new Error('Duplicate receipt ids in prune request.');
    }
    // Never turn a corrupted journal or modified receipt into a recorded gap.
    const report = await verifyJournal(auditDir, new Set(wanted));
    if (!report.ok) {
      throw new Error(
        report.firstFailure ?? 'Journal verification failed before prune.'
      );
    }
    const entries = await readJournalEntries(auditDir);
    const retained = new Set();
    const recordedDigests = new Map();
    const previousPrunes = new Map();
    for (const entry of entries) {
      if (entry.kind === 'run') {
        for (const receiptId of entry.receiptIds) retained.add(receiptId);
      } else if (entry.kind === 'receipt') {
        recordedDigests.set(entry.receiptId, entry.receiptSha256);
      } else if (entry.kind === 'prune') {
        for (const item of entry.pruned)
          previousPrunes.set(item.receiptId, entry);
      }
    }
    const pruned = [];
    const deletions = [];
    let retryEntry;
    for (const receiptId of wanted) {
      const previous = previousPrunes.get(receiptId);
      if (previous && (!retryEntry || previous.seq > retryEntry.seq)) {
        retryEntry = previous;
      }
      if (retained.has(receiptId)) {
        throw new Error(
          `Receipt ${receiptId} is referenced by a retained run and cannot be pruned.`
        );
      }
      if (!RECEIPT_ID_PATTERN.test(receiptId)) {
        throw new Error(`Receipt id is invalid: ${receiptId}`);
      }
      let bytes;
      try {
        bytes = await readFile(
          path.join(auditDir, 'archive', `${receiptId}.json`)
        );
      } catch (error) {
        if (error?.code === 'ENOENT') {
          if (previous) continue; // A retry may include an already-deleted receipt.
          throw new Error(
            `Archived receipt ${receiptId} was not found. Prune deletes archived receipts only.`
          );
        }
        throw error;
      }
      const receiptSha256 = sha256Hex(bytes);
      if (recordedDigests.get(receiptId) !== receiptSha256) {
        throw new Error(
          `Receipt ${receiptId} digest does not match the journal.`
        );
      }
      deletions.push(receiptId);
      // An interrupted prune already has its record; finish the deletion only.
      if (!previous) pruned.push({ receiptId, receiptSha256 });
    }
    let entry = retryEntry;
    if (pruned.length > 0) {
      const last = entries.at(-1);
      const body = {
        version: JOURNAL_VERSION,
        seq: last ? last.seq + 1 : 0,
        kind: 'prune',
        pruned,
        prevEntrySha256: last ? last.entrySha256 : null,
        recordedAt: new Date().toISOString(),
      };
      entry = { ...body, entrySha256: hashJournalEntry(body) };
      await appendFile(
        path.join(auditDir, 'journal.jsonl'),
        `${canonicalJson(entry)}\n`,
        { mode: 0o600 }
      );
    }
    if (!entry) throw new Error('No archived receipts to prune.');
    for (const receiptId of deletions) {
      await unlink(path.join(auditDir, 'archive', `${receiptId}.json`));
    }
    return entry;
  });
}

export async function verifyReceiptJournal(auditDir) {
  return verifyJournal(auditDir);
}

// Only the explicit prune operation under the journal lock may finish an
// interrupted deletion. Public verification still rejects a present receipt
// that the journal records as pruned.
async function verifyJournal(auditDir, pendingPrunes = new Set()) {
  const report = {
    ok: true,
    version: JOURNAL_VERSION,
    entries: 0,
    pruned: [],
    checkpoints: 0,
    firstFailure: null,
  };
  const fail = (message) => {
    report.ok = false;
    report.firstFailure = message;
    return report;
  };
  let entries;
  try {
    entries = await readJournalEntries(auditDir);
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error));
  }
  if (!(await journalExists(auditDir))) {
    const live = await listReceiptFiles(auditDir);
    const archived = await listReceiptFiles(path.join(auditDir, 'archive'));
    if (live.length || archived.length) {
      return fail(
        'Audit directory has receipts and no journal. Run knolo receipt journal migrate.'
      );
    }
    return report;
  }
  const pruned = new Set();
  for (const entry of entries) {
    if (entry?.kind === 'prune' && Array.isArray(entry.pruned)) {
      for (const item of entry.pruned) {
        if (item && typeof item.receiptId === 'string')
          pruned.add(item.receiptId);
      }
    }
  }
  const seenReceipts = new Map();
  const validatedPrunes = new Set();
  let prev = null;
  for (const [index, entry] of entries.entries()) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      return fail(`Journal entry ${index} is not an object.`);
    }
    if (entry.version !== JOURNAL_VERSION) {
      return fail(`Journal entry ${index} has an unsupported version.`);
    }
    if (entry.seq !== index) {
      return fail(
        `Journal entry ${index} has seq ${String(entry.seq)}; expected ${index}.`
      );
    }
    if (entry.prevEntrySha256 !== prev) {
      return fail(`Journal entry ${index} has a broken prevEntrySha256 link.`);
    }
    const { entrySha256, ...body } = entry;
    if (typeof entrySha256 !== 'string' || !HEX_64.test(entrySha256)) {
      return fail(`Journal entry ${index} has an invalid entrySha256.`);
    }
    if (hashJournalEntry(body) !== entrySha256) {
      return fail(`Journal entry ${index} entrySha256 does not match.`);
    }
    if (entry.kind === 'receipt') {
      if (
        !RECEIPT_ID_PATTERN.test(entry.receiptId) ||
        !HEX_64.test(entry.receiptSha256)
      ) {
        return fail(`Journal entry ${index} receipt fields are invalid.`);
      }
      const previousDigest = seenReceipts.get(entry.receiptId);
      if (
        previousDigest !== undefined &&
        previousDigest !== entry.receiptSha256
      ) {
        return fail(
          `Journal entry ${index} repeats receipt ${entry.receiptId} with a different digest.`
        );
      }
      if (validatedPrunes.has(entry.receiptId)) {
        return fail(
          `Journal entry ${index} records receipt ${entry.receiptId} after its prune.`
        );
      }
      seenReceipts.set(entry.receiptId, entry.receiptSha256);
      const found = await findReceiptBytes(auditDir, entry.receiptId);
      if (!found) {
        if (pruned.has(entry.receiptId)) {
          if (!report.pruned.includes(entry.receiptId))
            report.pruned.push(entry.receiptId);
        } else {
          return fail(
            `Journal entry ${index} receipt ${entry.receiptId} is missing.`
          );
        }
      } else if (sha256Hex(found.bytes) !== entry.receiptSha256) {
        return fail(
          `Journal entry ${index} receipt ${entry.receiptId} digest does not match.`
        );
      }
    } else if (entry.kind === 'run') {
      if (
        !RUN_ID_PATTERN.test(entry.runId) ||
        !RUN_ROOT_PATTERN.test(entry.runRoot)
      ) {
        return fail(`Journal entry ${index} run record is invalid.`);
      }
      if (!Array.isArray(entry.receiptIds)) {
        return fail(`Journal entry ${index} run receipt list is invalid.`);
      }
      for (const receiptId of entry.receiptIds) {
        if (!RECEIPT_ID_PATTERN.test(receiptId)) {
          return fail(`Journal entry ${index} has an invalid receiptId.`);
        }
      }
    } else if (entry.kind === 'prune') {
      if (!Array.isArray(entry.pruned) || entry.pruned.length === 0) {
        return fail(`Journal entry ${index} prune list is empty.`);
      }
      for (const item of entry.pruned) {
        if (
          !item ||
          !RECEIPT_ID_PATTERN.test(item.receiptId) ||
          !HEX_64.test(item.receiptSha256)
        ) {
          return fail(`Journal entry ${index} prune record is invalid.`);
        }
        const recordedDigest = seenReceipts.get(item.receiptId);
        if (recordedDigest === undefined) {
          return fail(
            `Journal entry ${index} prunes receipt ${item.receiptId} not recorded earlier.`
          );
        }
        if (recordedDigest !== item.receiptSha256) {
          return fail(
            `Journal entry ${index} pruned receipt ${item.receiptId} digest does not match the recorded receipt.`
          );
        }
        // Older versions appended a second identical record when retrying.
        validatedPrunes.add(item.receiptId);
        const found = await findReceiptBytes(auditDir, item.receiptId);
        if (
          found &&
          !(
            pendingPrunes.has(item.receiptId) &&
            found.location === 'archive' &&
            sha256Hex(found.bytes) === recordedDigest
          )
        ) {
          return fail(
            `Journal entry ${index} pruned receipt ${item.receiptId} is still present.`
          );
        }
      }
    } else {
      return fail(`Journal entry ${index} has an unknown kind.`);
    }
    prev = entrySha256;
  }
  report.entries = entries.length;
  for (const name of [
    ...(await listReceiptFiles(auditDir)),
    ...(await listReceiptFiles(path.join(auditDir, 'archive'))),
  ]) {
    const receiptId = name.slice(0, -'.json'.length);
    if (!seenReceipts.has(receiptId)) {
      return fail(`Receipt ${receiptId} is present and not in the journal.`);
    }
  }
  let checkpointText = '';
  try {
    checkpointText = await readFile(
      path.join(auditDir, 'journal.checkpoints.jsonl'),
      'utf8'
    );
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
  const checkpoints = checkpointText
    .split('\n')
    .filter((line) => line.trim())
    .map((line, index) => {
      try {
        return JSON.parse(line);
      } catch {
        throw new Error(`Checkpoint line ${index + 1} is invalid JSON.`);
      }
    });
  report.checkpoints = checkpoints.length;
  for (const [index, checkpoint] of checkpoints.entries()) {
    const failure = verifyCheckpoint(checkpoint, entries);
    if (failure) return fail(`Checkpoint ${index} ${failure}`);
  }
  return report;
}

function verifyCheckpoint(checkpoint, entries) {
  if (
    !checkpoint ||
    checkpoint.version !== CHECKPOINT_VERSION ||
    checkpoint.algorithm !== 'Ed25519' ||
    !Number.isInteger(checkpoint.seq) ||
    !HEX_64.test(checkpoint.entrySha256) ||
    typeof checkpoint.publicKey !== 'string' ||
    typeof checkpoint.signature !== 'string'
  ) {
    return 'is invalid.';
  }
  const entry = entries[checkpoint.seq];
  if (!entry || entry.entrySha256 !== checkpoint.entrySha256) {
    return 'does not match the journal.';
  }
  const payload = Buffer.from(
    canonicalJson({
      version: CHECKPOINT_VERSION,
      seq: checkpoint.seq,
      entrySha256: checkpoint.entrySha256,
    }),
    'utf8'
  );
  try {
    const publicKey = createPublicKey({
      key: Buffer.from(checkpoint.publicKey, 'base64'),
      format: 'der',
      type: 'spki',
    });
    const ok = verify(
      null,
      payload,
      publicKey,
      Buffer.from(checkpoint.signature, 'base64')
    );
    return ok ? null : 'signature does not verify.';
  } catch {
    return 'signature does not verify.';
  }
}

async function checkpointReceiptJournal(auditDir, keyFile) {
  return withAuditJournalLock(auditDir, async () => {
    const report = await verifyReceiptJournal(auditDir);
    if (!report.ok) {
      throw new Error(
        report.firstFailure ?? 'Journal verification failed before checkpoint.'
      );
    }
    const entries = await readJournalEntries(auditDir);
    const last = entries.at(-1);
    if (!last) throw new Error('Journal is empty. Nothing was signed.');
    const keyJson = JSON.parse(await readFile(keyFile, 'utf8'));
    const privateBytes = Buffer.from(
      keyJson.privateKey ?? keyJson.seed ?? '',
      'base64'
    );
    if (privateBytes.length < 32) {
      throw new Error(
        'Checkpoint key must contain a base64 privateKey or seed.'
      );
    }
    const privateKey =
      privateBytes.length === 32
        ? createPrivateKey({
            key: Buffer.concat([
              Buffer.from('302e020100300506032b657004220420', 'hex'),
              privateBytes,
            ]),
            format: 'der',
            type: 'pkcs8',
          })
        : createPrivateKey({
            key: privateBytes,
            format: 'der',
            type: 'pkcs8',
          });
    const publicKey = createPublicKey(privateKey);
    const payload = {
      version: CHECKPOINT_VERSION,
      seq: last.seq,
      entrySha256: last.entrySha256,
    };
    const signature = sign(
      null,
      Buffer.from(canonicalJson(payload), 'utf8'),
      privateKey
    );
    const checkpoint = {
      ...payload,
      algorithm: 'Ed25519',
      publicKey: publicKey
        .export({ format: 'der', type: 'spki' })
        .toString('base64'),
      signature: signature.toString('base64'),
      signedAt: new Date().toISOString(),
    };
    await appendFile(
      path.join(auditDir, 'journal.checkpoints.jsonl'),
      `${canonicalJson(checkpoint)}\n`,
      { mode: 0o600 }
    );
    return checkpoint;
  });
}
