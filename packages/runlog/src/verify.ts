import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import * as path from 'node:path';

import {
  mountKnowledgeImageV5,
  mountPackFromBuffer,
  packDigest,
  verifyKnoloReceiptBundleV1,
  verifyReceipt,
} from '@knolo/core';

import {
  assertEntryShape,
  canonicalJson,
  commitRunField,
  digestEntry,
} from './encode.js';
import {
  RUNLOG_FILE,
  RUNLOG_REDACTIONS_FILE,
  RUNLOG_SECRETS_FILE,
  type RunLogEntryV1,
  type RunLogSecretV1,
} from './types.js';

export { RUNLOG_REDACTIONS_FILE };

export type RunVerifyReportV1 =
  | {
      ok: true;
      runId: string;
      entries: number;
      runRoot: string;
      redactions: number;
      signed: boolean;
      anchored: boolean;
      incomplete: boolean;
    }
  | {
      ok: false;
      seq: number | null;
      code: string;
      message: string;
    };

export type VerifyRunLogOptionsV1 = {
  packs?: string | ((digest: string) => Promise<Uint8Array | null>);
  receipts?: string | ((receiptId: string) => Promise<Uint8Array | null>);
  answer?: string;
  expectedRoot?: string;
  allowIncomplete?: boolean;
  lockfile?: string;
  homeDir?: string;
  requireLinkedEvidence?: boolean;
  keys?: import('@knolo/core').Ed25519AuthorityKeyringV1;
  timestampRoots?: Uint8Array[];
  requireSignature?: boolean;
  requireAnchor?: boolean;
  journal?: string;
  now?: number;
  skipCheckpoints?: boolean;
};

const KIND_DATA: Record<string, { required: string[]; optional: string[] }> = {
  'run.started': {
    required: ['agentId', 'agentVersion', 'inputCommitment', 'policyDigest'],
    optional: ['parentRunId', 'parentRunRoot'],
  },
  'step.started': { required: ['index'], optional: [] },
  'step.completed': { required: ['index'], optional: [] },
  'model.call': {
    required: [
      'provider',
      'modelId',
      'params',
      'promptDigest',
      'responseDigest',
      'attempt',
    ],
    optional: ['usage', 'finishReason'],
  },
  'tool.call': {
    required: ['callId', 'tool', 'inputDigest'],
    optional: ['parentCallId'],
  },
  'tool.result': {
    required: ['callId', 'outputDigest', 'status'],
    optional: [],
  },
  retrieval: {
    required: [
      'receiptId',
      'receiptDigest',
      'receiptType',
      'packDigest',
      'packDigestType',
    ],
    optional: ['stateRoot', 'journalSeq'],
  },
  approval: {
    required: ['callId', 'decision', 'approver'],
    optional: ['reasonDigest'],
  },
  'child.started': {
    required: ['childRunId', 'agentId'],
    optional: [],
  },
  'child.completed': {
    required: ['childRunId', 'childRunRoot'],
    optional: [],
  },
  'run.completed': {
    required: ['status', 'answerDigest', 'retrievalSeqs'],
    optional: [],
  },
  'run.failed': {
    required: ['status', 'answerDigest', 'retrievalSeqs'],
    optional: [],
  },
};

const COMMITTED_FIELDS: Record<string, string[]> = {
  'run.started': ['input'],
  'model.call': ['prompt', 'response'],
  'tool.call': ['input'],
  'tool.result': ['output'],
  'run.completed': ['answer'],
  'run.failed': ['answer'],
};

export async function verifyRunLog(
  log: string | Uint8Array,
  options: VerifyRunLogOptionsV1 = {}
): Promise<RunVerifyReportV1> {
  try {
    const loaded = await loadLog(log);
    const entries = parseEntries(loaded.text);
    const secrets = await loadSecrets(loaded.dir);
    const redactions = await loadRedactions(loaded.dir);
    checkChain(entries);
    const redactionCount = checkCommitments(entries, secrets, redactions);
    checkLifecycle(entries, options.allowIncomplete === true);
    checkToolPairs(entries);
    if (options.requireLinkedEvidence !== false) {
      await checkRetrievals(entries, options);
    }
    checkAnswer(entries, secrets, options.answer);
    if (options.journal) {
      await checkJournalLinks(entries, options.journal);
    }
    let signed = false;
    let anchored = false;
    if (loaded.dir && options.skipCheckpoints !== true) {
      const { verifyRunCheckpoints } = await import('./checkpoint.js');
      const checkpointState = await verifyRunCheckpoints(loaded.dir, entries, {
        keys: options.keys,
        timestampRoots: options.timestampRoots,
        now: options.now,
        requireSignature: options.requireSignature,
        requireAnchor: options.requireAnchor,
      });
      signed = checkpointState.signed;
      anchored = checkpointState.anchored;
    } else if (options.requireSignature || options.requireAnchor) {
      throw new VerifyError(
        null,
        'CHECKPOINT',
        'Run log signature or anchor checks need a run directory.'
      );
    }
    const last = entries[entries.length - 1];
    if (options.expectedRoot && last.entryDigest !== options.expectedRoot) {
      return fail(
        last.seq,
        'ROOT_MISMATCH',
        'Run root does not match --expect-root.'
      );
    }
    const incomplete =
      last.kind !== 'run.completed' && last.kind !== 'run.failed';
    return {
      ok: true,
      runId: entries[0].runId,
      entries: entries.length,
      runRoot: last.entryDigest,
      redactions: redactionCount,
      signed,
      anchored,
      incomplete,
    };
  } catch (error) {
    if (error instanceof VerifyError) {
      return fail(error.seq, error.code, error.message);
    }
    return fail(
      null,
      'INVALID',
      error instanceof Error ? error.message : String(error)
    );
  }
}

class VerifyError extends Error {
  seq: number | null;
  code: string;
  constructor(seq: number | null, code: string, message: string) {
    super(message);
    this.seq = seq;
    this.code = code;
  }
}

function fail(
  seq: number | null,
  code: string,
  message: string
): RunVerifyReportV1 {
  return { ok: false, seq, code, message };
}

async function loadLog(
  log: string | Uint8Array
): Promise<{ dir: string | null; text: string }> {
  if (typeof log !== 'string') {
    return { dir: null, text: Buffer.from(log).toString('utf8') };
  }
  const resolved = path.resolve(log);
  try {
    const text = await readFile(resolved, 'utf8');
    return {
      dir:
        path.basename(resolved) === RUNLOG_FILE ? path.dirname(resolved) : null,
      text,
    };
  } catch (error) {
    if (
      (error as NodeJS.ErrnoException).code !== 'ENOENT' &&
      (error as NodeJS.ErrnoException).code !== 'EISDIR'
    ) {
      throw error;
    }
  }
  const text = await readFile(path.join(resolved, RUNLOG_FILE), 'utf8');
  return { dir: resolved, text };
}

function parseEntries(text: string): RunLogEntryV1[] {
  if (text.length === 0) {
    throw new VerifyError(null, 'EMPTY', 'Run log is empty.');
  }
  if (!text.endsWith('\n')) {
    throw new VerifyError(null, 'TRUNCATED', 'Run log is truncated.');
  }
  const lines = text.slice(0, -1).split('\n');
  return lines.map((line, index) => {
    if (!line) {
      throw new VerifyError(
        index,
        'TRUNCATED',
        'Run log contains an empty line.'
      );
    }
    assertNoDuplicateKeys(line, index);
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      throw new VerifyError(
        index,
        'TRUNCATED',
        'Run log line is not valid JSON.'
      );
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new VerifyError(index, 'FORMAT', 'Run log entry is not an object.');
    }
    try {
      assertEntryShape(parsed as Record<string, unknown>);
      assertKindData(parsed as RunLogEntryV1);
    } catch (error) {
      throw new VerifyError(
        index,
        'FORMAT',
        error instanceof Error ? error.message : String(error)
      );
    }
    if (canonicalJson(parsed) !== line) {
      throw new VerifyError(
        index,
        'CANONICAL',
        'Run log entry is not canonical JSON.'
      );
    }
    return parsed as RunLogEntryV1;
  });
}

function checkChain(entries: RunLogEntryV1[]): void {
  const runId = entries[0].runId;
  let prev: string | null = null;
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    if (entry.seq !== index) {
      throw new VerifyError(
        entry.seq,
        'SEQ',
        'Run log sequence is not contiguous.'
      );
    }
    if (entry.runId !== runId) {
      throw new VerifyError(entry.seq, 'RUN_ID', 'Run log run id changed.');
    }
    if (entry.prevEntryDigest !== prev) {
      throw new VerifyError(
        entry.seq,
        'CHAIN',
        'Run log previous digest does not match.'
      );
    }
    const { entryDigest, ...body } = entry;
    if (digestEntry(body) !== entryDigest) {
      throw new VerifyError(
        entry.seq,
        'DIGEST',
        'Run log entry digest mismatch.'
      );
    }
    prev = entryDigest;
  }
}

function checkLifecycle(
  entries: RunLogEntryV1[],
  allowIncomplete: boolean
): void {
  if (entries[0].kind !== 'run.started') {
    throw new VerifyError(
      0,
      'START',
      'Run log does not start with run.started.'
    );
  }
  const last = entries[entries.length - 1];
  const complete = last.kind === 'run.completed' || last.kind === 'run.failed';
  if (!complete && !allowIncomplete) {
    throw new VerifyError(last.seq, 'INCOMPLETE', 'Run log is incomplete.');
  }
  for (let index = 1; index < entries.length; index += 1) {
    if (
      entries[index].kind === 'run.started' ||
      ((entries[index].kind === 'run.completed' ||
        entries[index].kind === 'run.failed') &&
        index !== entries.length - 1)
    ) {
      throw new VerifyError(
        entries[index].seq,
        'LIFECYCLE',
        'Run log has an unexpected start or completion entry.'
      );
    }
  }
}

function checkToolPairs(entries: RunLogEntryV1[]): void {
  const open = new Map<string, number>();
  const seen = new Set<string>();
  for (const entry of entries) {
    if (entry.kind === 'tool.call') {
      const callId = String(entry.data.callId ?? '');
      if (!callId || seen.has(callId)) {
        throw new VerifyError(
          entry.seq,
          'TOOL_CALL',
          'Run log tool call id is missing or duplicated.'
        );
      }
      seen.add(callId);
      open.set(callId, entry.seq);
    }
    if (entry.kind === 'tool.result') {
      const callId = String(entry.data.callId ?? '');
      if (!open.has(callId)) {
        throw new VerifyError(
          entry.seq,
          'TOOL_RESULT',
          'Run log tool result has no matching call.'
        );
      }
      open.delete(callId);
    }
  }
  const last = entries[entries.length - 1];
  if (
    open.size > 0 &&
    (last.kind === 'run.completed' || last.kind === 'run.failed')
  ) {
    throw new VerifyError(
      last.seq,
      'TOOL_OPEN',
      'Run log completed with an unfinished tool call.'
    );
  }
}

function checkCommitments(
  entries: RunLogEntryV1[],
  secrets: RunLogSecretV1[],
  redactions: Array<{ seq: number; field: string }>
): number {
  const secretMap = new Map(
    secrets.map((secret) => [`${secret.seq}:${secret.field}`, secret])
  );
  const redacted = new Set(
    redactions.map((item) => `${item.seq}:${item.field}`)
  );
  let count = 0;
  for (const entry of entries) {
    const fields = [...(COMMITTED_FIELDS[entry.kind] ?? [])];
    if (entry.kind === 'approval' && entry.data.reasonDigest) {
      fields.push('reason');
    }
    for (const field of fields) {
      const key = `${entry.seq}:${field}`;
      const commitment = commitmentFor(entry, field);
      const secret = secretMap.get(key);
      const isRedacted = redacted.has(key);
      if (isRedacted && secret) {
        throw new VerifyError(
          entry.seq,
          'REDACTED_CONTENT',
          'A redacted field still contains content.'
        );
      }
      if (isRedacted) {
        count += 1;
        continue;
      }
      if (!secret) {
        throw new VerifyError(
          entry.seq,
          'MISSING_FIELD',
          `Run log field ${field} is missing without a redaction marker.`
        );
      }
      const expected = commitRunField(
        { runId: entry.runId, seq: entry.seq, field },
        secret.value,
        secret.salt
      );
      if (expected !== commitment) {
        throw new VerifyError(
          entry.seq,
          'COMMITMENT',
          `Run log field ${field} does not match its commitment.`
        );
      }
    }
  }
  return count;
}

function commitmentFor(entry: RunLogEntryV1, field: string): string {
  const key =
    field === 'input' && entry.kind === 'run.started'
      ? 'inputCommitment'
      : field === 'prompt'
        ? 'promptDigest'
        : field === 'response'
          ? 'responseDigest'
          : field === 'input'
            ? 'inputDigest'
            : field === 'output'
              ? 'outputDigest'
              : field === 'reason'
                ? 'reasonDigest'
                : 'answerDigest';
  const value = entry.data[key];
  if (typeof value !== 'string') {
    throw new VerifyError(
      entry.seq,
      'COMMITMENT',
      `Run log field ${field} has no commitment.`
    );
  }
  return value;
}

async function checkRetrievals(
  entries: RunLogEntryV1[],
  options: VerifyRunLogOptionsV1
): Promise<void> {
  const retrievals = entries.filter((entry) => entry.kind === 'retrieval');
  if (retrievals.length === 0) return;
  for (const entry of retrievals) {
    const receiptId = String(entry.data.receiptId ?? '');
    const receiptBytes = await resolveReceipt(receiptId, options.receipts);
    if (!receiptBytes) {
      throw new VerifyError(
        entry.seq,
        'RECEIPT_MISSING',
        'Linked receipt was not found.'
      );
    }
    const actual = `sha256-${createHash('sha256').update(receiptBytes).digest('hex')}`;
    if (actual !== entry.data.receiptDigest) {
      throw new VerifyError(
        entry.seq,
        'RECEIPT_DIGEST',
        'Linked receipt digest does not match.'
      );
    }
    const packBytes = await resolvePack(
      String(entry.data.packDigest ?? ''),
      options
    );
    if (!packBytes) {
      throw new VerifyError(
        entry.seq,
        'PACK_MISSING',
        'Linked pack was not found.'
      );
    }
    const actualPack =
      entry.data.packDigestType === 'pack-state'
        ? await readStateRoot(packBytes)
        : `sha256-${createHash('sha256').update(packBytes).digest('hex')}`;
    if (actualPack !== entry.data.packDigest) {
      throw new VerifyError(
        entry.seq,
        'PACK_DIGEST',
        'Linked pack digest does not match.'
      );
    }
    if (
      entry.data.packDigestType === 'pack-state' &&
      entry.data.stateRoot !== undefined &&
      entry.data.stateRoot !== entry.data.packDigest
    ) {
      throw new VerifyError(
        entry.seq,
        'PACK_DIGEST',
        'Linked pack state root does not match.'
      );
    }
    await verifyLinkedReceipt(receiptBytes, packBytes, entry);
  }
}

async function verifyLinkedReceipt(
  receiptBytes: Uint8Array,
  packBytes: Uint8Array,
  entry: RunLogEntryV1
): Promise<void> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(receiptBytes).toString('utf8'));
  } catch {
    throw new VerifyError(
      entry.seq,
      'RECEIPT_INVALID',
      'Linked receipt is not valid JSON.'
    );
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new VerifyError(
      entry.seq,
      'RECEIPT_INVALID',
      'Linked receipt is invalid.'
    );
  }
  const receipt = parsed as Record<string, unknown>;
  try {
    if (receipt.version === 'knolo-receipt-bundle-v1') {
      verifyKnoloReceiptBundleV1(receipt, packBytes);
      return;
    }
    if (receipt.version === 'receipt-v1') {
      verifyReceipt(
        receipt as never,
        mountPackFromBuffer(toArrayBuffer(packBytes))
      );
      return;
    }
    if (
      receipt.version === 'openclaw-knolo-query-v1' ||
      receipt.version === 'knolo-mcp-evidence-receipt-v1'
    ) {
      const packSha = createHash('sha256').update(packBytes).digest('hex');
      if (
        receipt.byteSha256 !== packSha &&
        receipt.byteSha256 !== `sha256-${packSha}`
      ) {
        throw new Error('Linked receipt pack digest does not match.');
      }
      return;
    }
    throw new Error('Linked receipt version is unknown.');
  } catch (error) {
    throw new VerifyError(
      entry.seq,
      'RECEIPT_VERIFY',
      error instanceof Error ? error.message : String(error)
    );
  }
}

function checkAnswer(
  entries: RunLogEntryV1[],
  secrets: RunLogSecretV1[],
  answer: string | undefined
): void {
  if (answer === undefined) return;
  const last = entries[entries.length - 1];
  if (last.kind !== 'run.completed' && last.kind !== 'run.failed') {
    throw new VerifyError(last.seq, 'ANSWER', 'Run log has no final answer.');
  }
  const secret = secrets.find(
    (item) => item.seq === last.seq && item.field === 'answer'
  );
  if (!secret) {
    throw new VerifyError(
      last.seq,
      'ANSWER',
      'Final answer is redacted or missing.'
    );
  }
  if (secret.value !== answer) {
    throw new VerifyError(last.seq, 'ANSWER', 'Final answer does not match.');
  }
  const expected = commitRunField(
    { runId: last.runId, seq: last.seq, field: 'answer' },
    answer,
    secret.salt
  );
  if (expected !== last.data.answerDigest) {
    throw new VerifyError(last.seq, 'ANSWER', 'Final answer does not match.');
  }
}

async function checkJournalLinks(
  entries: RunLogEntryV1[],
  journalDir: string
): Promise<void> {
  const journalFile = path.join(journalDir, 'journal.jsonl');
  let text: string;
  try {
    text = await readFile(journalFile, 'utf8');
  } catch {
    throw new VerifyError(null, 'JOURNAL', 'Receipt journal was not found.');
  }
  const journal = text
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Record<string, unknown>);
  const pruned = new Set<string>();
  for (const entry of journal) {
    if (entry.kind === 'prune' && Array.isArray(entry.pruned)) {
      for (const item of entry.pruned as Array<{ receiptId?: string }>) {
        if (item?.receiptId) pruned.add(item.receiptId);
      }
    }
  }
  for (const entry of entries) {
    if (entry.kind !== 'retrieval') continue;
    const receiptId = String(entry.data.receiptId ?? '');
    if (typeof entry.data.journalSeq === 'number') {
      const linked = journal[entry.data.journalSeq];
      if (
        !linked ||
        linked.kind !== 'receipt' ||
        linked.receiptId !== receiptId
      ) {
        throw new VerifyError(
          entry.seq,
          'JOURNAL',
          'Retrieval journal link does not match.'
        );
      }
    }
    const present = await receiptPresent(journalDir, receiptId);
    if (!present && !pruned.has(receiptId)) {
      throw new VerifyError(
        entry.seq,
        'JOURNAL',
        'Linked receipt was removed without a recorded prune.'
      );
    }
  }
}

async function receiptPresent(
  journalDir: string,
  receiptId: string
): Promise<boolean> {
  for (const candidate of [
    path.join(journalDir, `${receiptId}.json`),
    path.join(journalDir, 'archive', `${receiptId}.json`),
  ]) {
    try {
      await readFile(candidate);
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
  return false;
}

async function loadSecrets(dir: string | null): Promise<RunLogSecretV1[]> {
  if (!dir) return [];
  try {
    const text = await readFile(path.join(dir, RUNLOG_SECRETS_FILE), 'utf8');
    return parseJsonl(text) as RunLogSecretV1[];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

async function loadRedactions(
  dir: string | null
): Promise<Array<{ seq: number; field: string }>> {
  if (!dir) return [];
  try {
    const text = await readFile(path.join(dir, RUNLOG_REDACTIONS_FILE), 'utf8');
    return parseJsonl(text) as Array<{ seq: number; field: string }>;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

function parseJsonl(text: string): unknown[] {
  if (!text) return [];
  if (!text.endsWith('\n')) {
    throw new VerifyError(null, 'TRUNCATED', 'Sidecar file is truncated.');
  }
  return text
    .slice(0, -1)
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

async function resolveReceipt(
  receiptId: string,
  receipts: VerifyRunLogOptionsV1['receipts']
): Promise<Uint8Array | null> {
  if (!receipts) return null;
  if (typeof receipts === 'function') return receipts(receiptId);
  for (const candidate of [
    path.join(receipts, `${receiptId}.json`),
    path.join(receipts, `${receiptId}.receipt.json`),
    path.join(receipts, 'archive', `${receiptId}.json`),
    path.join(receipts, 'archive', `${receiptId}.receipt.json`),
  ]) {
    try {
      return await readFile(candidate);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
  return null;
}

async function resolvePack(
  digest: string,
  options: VerifyRunLogOptionsV1
): Promise<Uint8Array | null> {
  if (typeof options.packs === 'function') return options.packs(digest);
  if (typeof options.packs === 'string') {
    const found = await findPackInDir(options.packs, digest);
    if (found) return found;
  }
  if (options.lockfile) {
    return findPackInLock(options.lockfile, digest, options.homeDir);
  }
  return null;
}

async function findPackInDir(
  dir: string,
  digest: string
): Promise<Uint8Array | null> {
  const names = await readdir(dir).catch(() => []);
  for (const name of names) {
    const filePath = path.join(dir, name);
    try {
      const bytes = await readFile(filePath);
      const imageDigest = `sha256-${createHash('sha256').update(bytes).digest('hex')}`;
      if (imageDigest === digest || (await readStateRoot(bytes)) === digest) {
        return bytes;
      }
    } catch {
      // Skip unreadable pack candidates.
    }
  }
  return null;
}

async function findPackInLock(
  lockfile: string,
  digest: string,
  homeDir?: string
): Promise<Uint8Array | null> {
  const lock = JSON.parse(await readFile(lockfile, 'utf8')) as {
    packs?: Record<
      string,
      { sha256?: string; history?: Array<{ sha256?: string }> }
    >;
  };
  const home = homeDir ?? homedir();
  const hashes = new Set<string>();
  for (const entry of Object.values(lock.packs ?? {})) {
    if (entry.sha256) hashes.add(entry.sha256);
    for (const item of entry.history ?? []) {
      if (item.sha256) hashes.add(item.sha256);
    }
  }
  for (const sha of hashes) {
    const cached = path.join(home, '.knolo', 'cache', 'sha256', `${sha}.knolo`);
    try {
      const bytes = await readFile(cached);
      const imageDigest = `sha256-${createHash('sha256').update(bytes).digest('hex')}`;
      if (
        imageDigest === digest ||
        sha === digest.replace(/^sha256-/, '') ||
        (await readStateRoot(bytes)) === digest
      ) {
        return bytes;
      }
    } catch {
      // Keep looking through historical pins.
    }
  }
  return null;
}

async function readStateRoot(bytes: Uint8Array): Promise<string | null> {
  try {
    const mounted = mountKnowledgeImageV5(bytes) as { stateRoot?: string };
    if (typeof mounted.stateRoot === 'string') return mounted.stateRoot;
  } catch {
    // Fall through to the V4 pack digest.
  }
  try {
    return packDigest(mountPackFromBuffer(toArrayBuffer(bytes)));
  } catch {
    return null;
  }
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer;
}

function assertKindData(entry: RunLogEntryV1): void {
  const spec = KIND_DATA[entry.kind];
  if (!spec) {
    throw new Error('Run log entry kind is unknown.');
  }
  const allowed = new Set([...spec.required, ...spec.optional]);
  for (const key of Object.keys(entry.data)) {
    if (!allowed.has(key)) {
      throw new Error('Run log entry has an unknown field.');
    }
  }
  for (const key of spec.required) {
    if (!Object.prototype.hasOwnProperty.call(entry.data, key)) {
      throw new Error('Run log entry is missing a required field.');
    }
  }
}

function assertNoDuplicateKeys(line: string, seq: number): void {
  const stack: Array<Set<string> | null> = [];
  let index = 0;
  while (index < line.length) {
    const char = line[index];
    if (char === '{') {
      stack.push(new Set());
      index += 1;
      continue;
    }
    if (char === '[') {
      stack.push(null);
      index += 1;
      continue;
    }
    if (char === '}' || char === ']') {
      stack.pop();
      index += 1;
      continue;
    }
    if (char === '"') {
      const start = index;
      index += 1;
      while (index < line.length) {
        if (line[index] === '\\') {
          index += 2;
          continue;
        }
        if (line[index] === '"') break;
        index += 1;
      }
      const raw = line.slice(start, index + 1);
      index += 1;
      let lookahead = index;
      while (line[lookahead] === ' ') lookahead += 1;
      const current = stack[stack.length - 1];
      if (line[lookahead] === ':' && current) {
        const key = JSON.parse(raw) as string;
        if (current.has(key)) {
          throw new VerifyError(
            seq,
            'DUPLICATE_KEY',
            'Run log entry has a duplicate JSON key.'
          );
        }
        current.add(key);
      }
      continue;
    }
    index += 1;
  }
}
