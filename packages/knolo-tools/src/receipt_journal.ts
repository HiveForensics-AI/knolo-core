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
  rename,
  stat,
  unlink,
  writeFile,
} from 'node:fs/promises';
import * as path from 'node:path';

export const KNOLO_RECEIPT_JOURNAL_VERSION = 'knolo-receipt-journal-v1';
export const KNOLO_RECEIPT_JOURNAL_CHECKPOINT_VERSION =
  'knolo-receipt-journal-checkpoint-v1';
export const RECEIPT_JOURNAL_FILE = 'journal.jsonl';
export const RECEIPT_JOURNAL_CHECKPOINT_FILE = 'journal.checkpoints.jsonl';
export const RECEIPT_JOURNAL_LOCK_FILE = '.journal.lock';
export const RECEIPT_ARCHIVE_DIR = 'archive';

const RECEIPT_FILE_PATTERN = /^(?:qr|er)_[a-f0-9]{24}\.json$/u;
const RECEIPT_ID_PATTERN = /^(?:qr|er)_[a-f0-9]{24}$/u;
const RUN_ID_PATTERN = /^run_[a-f0-9]{24}$/u;
const RUN_ROOT_PATTERN = /^sha256-[a-f0-9]{64}$/u;
const HEX_64 = /^[a-f0-9]{64}$/;
const LOCK_STALE_MS = 30_000;
const LOCK_TIMEOUT_MS = 15_000;

export type ReceiptJournalReceiptEntry = {
  version: typeof KNOLO_RECEIPT_JOURNAL_VERSION;
  seq: number;
  kind: 'receipt';
  receiptId: string;
  receiptSha256: string;
  prevEntrySha256: string | null;
  recordedAt: string;
  entrySha256: string;
};

export type ReceiptJournalPruneEntry = {
  version: typeof KNOLO_RECEIPT_JOURNAL_VERSION;
  seq: number;
  kind: 'prune';
  pruned: Array<{ receiptId: string; receiptSha256: string }>;
  prevEntrySha256: string | null;
  recordedAt: string;
  entrySha256: string;
};

export type ReceiptJournalRunEntry = {
  version: typeof KNOLO_RECEIPT_JOURNAL_VERSION;
  seq: number;
  kind: 'run';
  runId: string;
  runRoot: string;
  receiptIds: string[];
  prevEntrySha256: string | null;
  recordedAt: string;
  entrySha256: string;
};

export type ReceiptJournalEntry =
  | ReceiptJournalReceiptEntry
  | ReceiptJournalPruneEntry
  | ReceiptJournalRunEntry;

export type ReceiptJournalCheckpoint = {
  version: typeof KNOLO_RECEIPT_JOURNAL_CHECKPOINT_VERSION;
  seq: number;
  entrySha256: string;
  algorithm: 'Ed25519';
  publicKey: string;
  signature: string;
  signedAt: string;
};

export type ReceiptJournalVerifyReport = {
  ok: boolean;
  version: typeof KNOLO_RECEIPT_JOURNAL_VERSION;
  entries: number;
  pruned: string[];
  checkpoints: number;
  firstFailure: string | null;
};

export function journalPath(auditDir: string): string {
  return path.join(auditDir, RECEIPT_JOURNAL_FILE);
}

export function checkpointPath(auditDir: string): string {
  return path.join(auditDir, RECEIPT_JOURNAL_CHECKPOINT_FILE);
}

export function archiveDir(auditDir: string): string {
  return path.join(auditDir, RECEIPT_ARCHIVE_DIR);
}

export function sha256Hex(bytes: Uint8Array | string): string {
  return createHash('sha256').update(bytes).digest('hex');
}

export function canonicalizeJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalizeJson);
  if (value && typeof value === 'object') {
    const source = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(source).sort()) {
      if (source[key] !== undefined)
        sorted[key] = canonicalizeJson(source[key]);
    }
    return sorted;
  }
  return value;
}

export function canonicalJson(value: unknown): string {
  return JSON.stringify(canonicalizeJson(value));
}

function retainedReceiptIds(entries: ReceiptJournalEntry[]): Set<string> {
  const retained = new Set<string>();
  for (const entry of entries) {
    if (entry?.kind === 'run' && Array.isArray(entry.receiptIds)) {
      for (const receiptId of entry.receiptIds) retained.add(receiptId);
    }
  }
  return retained;
}

export function hashJournalEntry(
  entry: Omit<ReceiptJournalEntry, 'entrySha256'>
): string {
  return sha256Hex(canonicalJson(entry));
}

export async function withAuditJournalLock<T>(
  auditDir: string,
  work: () => Promise<T>
): Promise<T> {
  await mkdir(auditDir, { recursive: true, mode: 0o700 });
  const lockPath = path.join(auditDir, RECEIPT_JOURNAL_LOCK_FILE);
  const started = Date.now();
  let handle: Awaited<ReturnType<typeof open>> | undefined;
  while (!handle) {
    try {
      handle = await open(lockPath, 'wx', 0o600);
      await handle.writeFile(`${process.pid}\n`);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== 'EEXIST') throw error;
      await stealStaleLock(lockPath);
      if (Date.now() - started > LOCK_TIMEOUT_MS) {
        throw new Error('Timed out waiting for the audit journal lock.');
      }
      await delay(25);
    }
  }
  try {
    return await work();
  } finally {
    await handle.close().catch(() => {});
    await unlink(lockPath).catch(() => {});
  }
}

async function stealStaleLock(lockPath: string): Promise<void> {
  try {
    const metadata = await stat(lockPath);
    if (Date.now() - metadata.mtimeMs > LOCK_STALE_MS) {
      await unlink(lockPath);
    }
  } catch {
    // Another writer may have released the lock.
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export async function readJournalEntries(
  auditDir: string
): Promise<ReceiptJournalEntry[]> {
  let text: string;
  try {
    text = await readFile(journalPath(auditDir), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
  const entries: ReceiptJournalEntry[] = [];
  for (const [index, line] of text.split('\n').entries()) {
    if (!line.trim()) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      throw new Error(`Journal line ${index + 1} is invalid JSON.`);
    }
    entries.push(parsed as ReceiptJournalEntry);
  }
  return entries;
}

export async function journalExists(auditDir: string): Promise<boolean> {
  try {
    const metadata = await stat(journalPath(auditDir));
    return metadata.isFile();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw error;
  }
}

export async function listLiveReceiptFiles(
  auditDir: string
): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(auditDir, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
  return entries
    .filter((entry) => entry.isFile() && RECEIPT_FILE_PATTERN.test(entry.name))
    .map((entry) => entry.name)
    .sort();
}

export async function listArchivedReceiptFiles(
  auditDir: string
): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(archiveDir(auditDir), { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
  return entries
    .filter((entry) => entry.isFile() && RECEIPT_FILE_PATTERN.test(entry.name))
    .map((entry) => entry.name)
    .sort();
}

export async function findReceiptBytes(
  auditDir: string,
  receiptId: string
): Promise<{ bytes: Buffer; location: 'live' | 'archive' } | null> {
  const live = path.join(auditDir, `${receiptId}.json`);
  try {
    return { bytes: await readFile(live), location: 'live' };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  const archived = path.join(archiveDir(auditDir), `${receiptId}.json`);
  try {
    return { bytes: await readFile(archived), location: 'archive' };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  return null;
}

export async function migrateJournalFromReceipts(
  auditDir: string
): Promise<{ migrated: number }> {
  if (await journalExists(auditDir)) {
    return { migrated: 0 };
  }
  const names = [
    ...(await listLiveReceiptFiles(auditDir)),
    ...(await listArchivedReceiptFiles(auditDir)),
  ].sort();
  let prev: string | null = null;
  let seq = 0;
  const lines: string[] = [];
  for (const name of names) {
    const receiptId = name.slice(0, -'.json'.length);
    const found = await findReceiptBytes(auditDir, receiptId);
    if (!found) continue;
    let recordedAt = new Date().toISOString();
    try {
      const parsed = JSON.parse(
        found.bytes.toString('utf8').replace(/^\uFEFF/, '')
      );
      if (parsed && typeof parsed.createdAt === 'string' && parsed.createdAt) {
        recordedAt = parsed.createdAt;
      }
    } catch {
      // Keep the local-clock fallback when the receipt JSON cannot be read.
    }
    const body: Omit<ReceiptJournalReceiptEntry, 'entrySha256'> = {
      version: KNOLO_RECEIPT_JOURNAL_VERSION,
      seq,
      kind: 'receipt',
      receiptId,
      receiptSha256: sha256Hex(found.bytes),
      prevEntrySha256: prev,
      recordedAt,
    };
    const entry: ReceiptJournalReceiptEntry = {
      ...body,
      entrySha256: hashJournalEntry(body),
    };
    lines.push(canonicalJson(entry));
    prev = entry.entrySha256;
    seq += 1;
  }
  if (lines.length === 0) {
    await writeFile(journalPath(auditDir), '', { mode: 0o600 });
    return { migrated: 0 };
  }
  await writeFile(journalPath(auditDir), `${lines.join('\n')}\n`, {
    mode: 0o600,
  });
  return { migrated: lines.length };
}

export async function appendReceiptJournalEntry(
  auditDir: string,
  receiptId: string,
  receiptBytes: Uint8Array,
  recordedAt: string
): Promise<ReceiptJournalReceiptEntry> {
  if (!RECEIPT_ID_PATTERN.test(receiptId)) {
    throw new Error('Journal receipt id is invalid.');
  }
  if (!(await journalExists(auditDir))) {
    await writeFile(journalPath(auditDir), '', { mode: 0o600 });
  }
  const entries = await readJournalEntries(auditDir);
  const last = entries.at(-1);
  const body: Omit<ReceiptJournalReceiptEntry, 'entrySha256'> = {
    version: KNOLO_RECEIPT_JOURNAL_VERSION,
    seq: last ? last.seq + 1 : 0,
    kind: 'receipt',
    receiptId,
    receiptSha256: sha256Hex(receiptBytes),
    prevEntrySha256: last ? last.entrySha256 : null,
    recordedAt,
  };
  const entry: ReceiptJournalReceiptEntry = {
    ...body,
    entrySha256: hashJournalEntry(body),
  };
  await appendFile(journalPath(auditDir), `${canonicalJson(entry)}\n`, {
    mode: 0o600,
  });
  return entry;
}

export async function appendRunJournalEntry(
  auditDir: string,
  input: {
    runId: string;
    runRoot: string;
    receiptIds: string[];
    recordedAt: string;
  }
): Promise<ReceiptJournalRunEntry> {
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
      await writeFile(journalPath(auditDir), '', { mode: 0o600 });
    }
    const entries = await readJournalEntries(auditDir);
    const last = entries.at(-1);
    const body: Omit<ReceiptJournalRunEntry, 'entrySha256'> = {
      version: KNOLO_RECEIPT_JOURNAL_VERSION,
      seq: last ? last.seq + 1 : 0,
      kind: 'run',
      runId: input.runId,
      runRoot: input.runRoot,
      receiptIds: [...input.receiptIds],
      prevEntrySha256: last ? last.entrySha256 : null,
      recordedAt: input.recordedAt,
    };
    const entry: ReceiptJournalRunEntry = {
      ...body,
      entrySha256: hashJournalEntry(body),
    };
    await appendFile(journalPath(auditDir), `${canonicalJson(entry)}\n`, {
      mode: 0o600,
    });
    return entry;
  });
}

export async function archiveOldestReceipt(
  auditDir: string,
  fileName: string
): Promise<void> {
  await mkdir(archiveDir(auditDir), { recursive: true, mode: 0o700 });
  await rename(
    path.join(auditDir, fileName),
    path.join(archiveDir(auditDir), fileName)
  );
}

export async function pruneArchivedReceipts(
  auditDir: string,
  receiptIds?: string[]
): Promise<ReceiptJournalPruneEntry> {
  return withAuditJournalLock(auditDir, async () => {
    if (!(await journalExists(auditDir))) {
      await migrateJournalFromReceipts(auditDir);
    }
    const archived = await listArchivedReceiptFiles(auditDir);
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
    const retained = retainedReceiptIds(entries);
    const recordedDigests = new Map(
      entries.flatMap((entry) =>
        entry.kind === 'receipt'
          ? [[entry.receiptId, entry.receiptSha256] as const]
          : []
      )
    );
    for (const receiptId of wanted) {
      if (retained.has(receiptId)) {
        throw new Error(
          `Receipt ${receiptId} is referenced by a retained run and cannot be pruned.`
        );
      }
    }
    const previousPrunes = new Map<string, ReceiptJournalPruneEntry>();
    for (const entry of entries) {
      if (entry.kind === 'prune') {
        for (const item of entry.pruned)
          previousPrunes.set(item.receiptId, entry);
      }
    }
    const pruned: Array<{ receiptId: string; receiptSha256: string }> = [];
    const deletions: string[] = [];
    let retryEntry: ReceiptJournalPruneEntry | undefined;
    for (const receiptId of wanted) {
      const previous = previousPrunes.get(receiptId);
      if (previous && (!retryEntry || previous.seq > retryEntry.seq)) {
        retryEntry = previous;
      }
      if (!RECEIPT_ID_PATTERN.test(receiptId)) {
        throw new Error(`Receipt id is invalid: ${receiptId}`);
      }
      const archivedPath = path.join(archiveDir(auditDir), `${receiptId}.json`);
      let bytes: Buffer;
      try {
        bytes = await readFile(archivedPath);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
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
      const body: Omit<ReceiptJournalPruneEntry, 'entrySha256'> = {
        version: KNOLO_RECEIPT_JOURNAL_VERSION,
        seq: last ? last.seq + 1 : 0,
        kind: 'prune',
        pruned,
        prevEntrySha256: last ? last.entrySha256 : null,
        recordedAt: new Date().toISOString(),
      };
      entry = { ...body, entrySha256: hashJournalEntry(body) };
      await appendFile(journalPath(auditDir), `${canonicalJson(entry)}\n`, {
        mode: 0o600,
      });
    }
    if (!entry) throw new Error('No archived receipts to prune.');
    for (const receiptId of deletions) {
      await unlink(path.join(archiveDir(auditDir), `${receiptId}.json`));
    }
    return entry;
  });
}

export async function verifyReceiptJournal(
  auditDir: string
): Promise<ReceiptJournalVerifyReport> {
  return verifyJournal(auditDir);
}

// Only the explicit prune operation under the journal lock may finish an
// interrupted deletion. Public verification still rejects a present receipt
// that the journal records as pruned.
async function verifyJournal(
  auditDir: string,
  pendingPrunes: ReadonlySet<string> = new Set()
): Promise<ReceiptJournalVerifyReport> {
  const report: ReceiptJournalVerifyReport = {
    ok: true,
    version: KNOLO_RECEIPT_JOURNAL_VERSION,
    entries: 0,
    pruned: [],
    checkpoints: 0,
    firstFailure: null,
  };
  const fail = (message: string): ReceiptJournalVerifyReport => {
    report.ok = false;
    report.firstFailure = message;
    return report;
  };
  let entries: ReceiptJournalEntry[];
  try {
    entries = await readJournalEntries(auditDir);
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error));
  }
  if (!(await journalExists(auditDir))) {
    const live = await listLiveReceiptFiles(auditDir);
    const archived = await listArchivedReceiptFiles(auditDir);
    if (live.length || archived.length) {
      return fail(
        'Audit directory has receipts and no journal. Run knolo receipt journal migrate.'
      );
    }
    return report;
  }
  const pruned = new Set<string>();
  for (const entry of entries) {
    if (entry?.kind === 'prune' && Array.isArray(entry.pruned)) {
      for (const item of entry.pruned) {
        if (item && typeof item.receiptId === 'string')
          pruned.add(item.receiptId);
      }
    }
  }
  const seenReceipts = new Map<string, string>();
  const validatedPrunes = new Set<string>();
  let prev: string | null = null;
  for (const [index, entry] of entries.entries()) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      return fail(`Journal entry ${index} is not an object.`);
    }
    if (entry.version !== KNOLO_RECEIPT_JOURNAL_VERSION) {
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
    const expected = hashJournalEntry(
      body as Omit<ReceiptJournalEntry, 'entrySha256'>
    );
    if (expected !== entrySha256) {
      return fail(`Journal entry ${index} entrySha256 does not match.`);
    }
    if (entry.kind === 'receipt') {
      if (!RECEIPT_ID_PATTERN.test(entry.receiptId)) {
        return fail(`Journal entry ${index} has an invalid receiptId.`);
      }
      if (!HEX_64.test(entry.receiptSha256)) {
        return fail(`Journal entry ${index} has an invalid receiptSha256.`);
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
          if (!report.pruned.includes(entry.receiptId)) {
            report.pruned.push(entry.receiptId);
          }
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
        pruned.add(item.receiptId);
        if (!report.pruned.includes(item.receiptId)) {
          report.pruned.push(item.receiptId);
        }
      }
    } else {
      return fail(`Journal entry ${index} has an unknown kind.`);
    }
    prev = entrySha256;
  }
  report.entries = entries.length;

  for (const name of [
    ...(await listLiveReceiptFiles(auditDir)),
    ...(await listArchivedReceiptFiles(auditDir)),
  ]) {
    const receiptId = name.slice(0, -'.json'.length);
    if (!seenReceipts.has(receiptId)) {
      return fail(`Receipt ${receiptId} is present and not in the journal.`);
    }
  }

  const checkpoints = await readCheckpoints(auditDir);
  report.checkpoints = checkpoints.length;
  for (const [index, checkpoint] of checkpoints.entries()) {
    const failure = verifyCheckpoint(checkpoint, entries);
    if (failure) {
      return fail(`Checkpoint ${index} ${failure}`);
    }
  }
  return report;
}

async function readCheckpoints(
  auditDir: string
): Promise<ReceiptJournalCheckpoint[]> {
  let text: string;
  try {
    text = await readFile(checkpointPath(auditDir), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
  const checkpoints: ReceiptJournalCheckpoint[] = [];
  for (const [index, line] of text.split('\n').entries()) {
    if (!line.trim()) continue;
    try {
      checkpoints.push(JSON.parse(line) as ReceiptJournalCheckpoint);
    } catch {
      throw new Error(`Checkpoint line ${index + 1} is invalid JSON.`);
    }
  }
  return checkpoints;
}

function verifyCheckpoint(
  checkpoint: ReceiptJournalCheckpoint,
  entries: ReceiptJournalEntry[]
): string | null {
  if (
    !checkpoint ||
    checkpoint.version !== KNOLO_RECEIPT_JOURNAL_CHECKPOINT_VERSION ||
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
      version: KNOLO_RECEIPT_JOURNAL_CHECKPOINT_VERSION,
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

export async function checkpointReceiptJournal(
  auditDir: string,
  keyFile: string
): Promise<ReceiptJournalCheckpoint> {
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
    const keyJson = JSON.parse(await readFile(keyFile, 'utf8')) as {
      privateKey?: string;
      seed?: string;
      publicKey?: string;
    };
    const privateBytes = Buffer.from(
      keyJson.privateKey ?? keyJson.seed ?? '',
      'base64'
    );
    if (privateBytes.length !== 32 && privateBytes.length < 32) {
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
      version:
        KNOLO_RECEIPT_JOURNAL_CHECKPOINT_VERSION as typeof KNOLO_RECEIPT_JOURNAL_CHECKPOINT_VERSION,
      seq: last.seq,
      entrySha256: last.entrySha256,
    };
    const signature = sign(
      null,
      Buffer.from(canonicalJson(payload), 'utf8'),
      privateKey
    );
    const checkpoint: ReceiptJournalCheckpoint = {
      ...payload,
      algorithm: 'Ed25519',
      publicKey: publicKey
        .export({ format: 'der', type: 'spki' })
        .toString('base64'),
      signature: signature.toString('base64'),
      signedAt: new Date().toISOString(),
    };
    await appendFile(
      checkpointPath(auditDir),
      `${canonicalJson(checkpoint)}\n`,
      { mode: 0o600 }
    );
    return checkpoint;
  });
}

export async function migrateReceiptJournal(
  auditDir: string
): Promise<{ migrated: number }> {
  return withAuditJournalLock(auditDir, () =>
    migrateJournalFromReceipts(auditDir)
  );
}
