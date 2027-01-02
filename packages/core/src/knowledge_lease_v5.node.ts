import {
  closeSync,
  fstatSync,
  fsyncSync,
  ftruncateSync,
  linkSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  renameSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeSync,
} from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';

export type DurableKnowledgeWriterLeaseRecordV1 = {
  version: 1;
  ownerId: string;
  token: string;
  issuedAt: number;
  expiresAt: number;
};

export type DurableKnowledgeWriterLeaseOptionsV1 = {
  ownerId?: string;
  ttlMs: number;
  now?: () => number;
  token?: string;
  recoverStale?: boolean;
  /**
   * How the public lease path is published.
   *
   * - `auto` (default): use a symlink, and fall back to a hard link when the
   *   platform refuses symlinks. Windows without Developer Mode or an
   *   elevated token fails with `EPERM`, which would otherwise make every
   *   leased durable store unusable for ordinary users.
   * - `symlink`: never fall back.
   * - `hardlink`: always use a hard link.
   *
   * Both forms are created with an exclusive, atomic filesystem call, so the
   * exclusion and fencing guarantees are the same.
   */
  publication?: 'auto' | 'symlink' | 'hardlink';
};

/** Tries before `acquire` gives up on a path that keeps changing hands. */
const MAX_ACQUIRE_ATTEMPTS = 10;

/**
 * A small, host-owned writer lease for a durable V5 image.
 *
 * Lease recovery is deliberately opt-in. A process must explicitly request
 * recovery after checking the expired record; a live lease is never removed
 * as part of normal open or close behavior.
 */
export class DurableKnowledgeWriterLeaseV5 {
  private released = false;

  private constructor(
    readonly leasePath: string,
    private record: DurableKnowledgeWriterLeaseRecordV1,
    private readonly clock: () => number,
    private readonly recordPath: string,
    private readonly recordFd: number
  ) {}

  static acquire(
    leasePath: string,
    options: DurableKnowledgeWriterLeaseOptionsV1
  ): DurableKnowledgeWriterLeaseV5 {
    const snapped = snapshotOptions(options);
    const clock = snapped.now ?? Date.now;
    const now = validateNow(clock());
    const record = createRecord(snapped, now);
    mkdirSync(dirname(leasePath), { recursive: true });

    const publication = snapped.publication ?? 'auto';
    let leaseFile: LeaseFileHandle | undefined;
    for (let attempt = 1; !leaseFile; attempt += 1) {
      try {
        leaseFile = createLeaseFile(leasePath, record, publication);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
        let failure = error;
        try {
          if (!snapped.recoverStale) {
            throw leaseConflict(leasePath, readLeaseRecord(leasePath), now);
          }
          recoverStaleWriterLeaseV5(leasePath, clock);
        } catch (conflict) {
          if (!leaseWentAway(conflict)) throw conflict;
          failure = conflict;
        }
        if (attempt === MAX_ACQUIRE_ATTEMPTS) throw failure;
      }
    }

    return new DurableKnowledgeWriterLeaseV5(
      leasePath,
      record,
      clock,
      leaseFile.recordPath,
      leaseFile.recordFd
    );
  }

  snapshot(): DurableKnowledgeWriterLeaseRecordV1 {
    return { ...this.record };
  }

  assertActive(): void {
    if (this.released) throw new Error('V5 writer lease has been released.');
    const current = readLeaseRecord(this.leasePath);
    if (!sameLease(current, this.record)) {
      throw new Error('V5 writer lease ownership was lost.');
    }
    if (validateNow(this.clock()) >= current.expiresAt) {
      throw new Error('V5 writer lease has expired.');
    }
  }

  renew(
    ttlMs = this.record.expiresAt - this.record.issuedAt
  ): DurableKnowledgeWriterLeaseRecordV1 {
    this.assertActive();
    validateTtl(ttlMs);
    const now = validateNow(this.clock());
    const expiresAt = safeAdd(now, ttlMs);
    const next = {
      ...this.record,
      issuedAt: now,
      expiresAt,
    };
    // Renew the immutable record selected at acquire time. The public lease
    // path is only a symlink (or hard link) to that record, so a successor can
    // replace the link without an old owner being able to overwrite the
    // successor.
    writeLeaseRecord(this.recordFd, next);
    try {
      const current = readLeaseRecord(this.leasePath);
      if (
        !publishesRecord(this.leasePath, this.recordPath, this.recordFd) ||
        !sameLease(current, next)
      ) {
        throw new Error('V5 writer lease ownership was lost.');
      }
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === 'V5 writer lease ownership was lost.'
      ) {
        throw error;
      }
      throw new Error('V5 writer lease ownership was lost.');
    }
    this.record = next;
    return this.snapshot();
  }

  release(): void {
    if (this.released) return;
    try {
      const current = readLeaseRecord(this.leasePath);
      if (
        !sameLease(current, this.record) ||
        !publishesRecord(this.leasePath, this.recordPath, this.recordFd)
      ) {
        throw new Error('V5 writer lease ownership was lost.');
      }
      unlinkSync(this.leasePath);
      rmSync(this.recordPath, { force: true });
    } finally {
      closeSync(this.recordFd);
      this.released = true;
    }
  }
}

/** Remove one verified, expired lease record. Returns false when no record exists. */
export function recoverStaleWriterLeaseV5(
  leasePath: string,
  now: (() => number) | number = Date.now
): boolean {
  let record: DurableKnowledgeWriterLeaseRecordV1;
  try {
    record = readLeaseRecord(leasePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw error;
  }
  const clock = typeof now === 'function' ? now : () => now;
  const currentNow = validateNow(clock());
  if (currentNow < record.expiresAt) {
    throw new Error(
      `V5 writer lease is still active until ${record.expiresAt}.`
    );
  }

  const recordPath = currentLeaseRecordPath(leasePath);
  const linkedRecords = recordPath ? [] : hardLinkedRecordPaths(leasePath);

  // Re-read before unlinking so an intervening renewal or replacement is not
  // silently removed by the recovery caller. A lease acquired by this V5
  // implementation publishes a private record through a symlink. Removing
  // that symlink fences the old owner from the pathname before a successor
  // can publish its own record.
  const confirmed = readLeaseRecord(leasePath);
  if (
    !sameLease(confirmed, record) ||
    currentLeaseRecordPath(leasePath) !== recordPath ||
    !sameFiles(linkedRecords, hardLinkedRecordPaths(leasePath))
  ) {
    throw new Error('V5 writer lease changed during stale recovery.');
  }

  try {
    unlinkSync(leasePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw error;
  }
  if (recordPath) removeRecordFile(recordPath);
  for (const linked of linkedRecords) removeRecordFile(linked);
  return true;
}

/**
 * Remove a lease record name.
 *
 * Node 20 on Windows marks a file deleted with `FileDispositionInformation`.
 * The directory entry stays until the last handle closes, and stale recovery
 * runs while the old owner still holds the record fd, so a plain delete leaves
 * the private record in the lease directory. Moving the name first drops that
 * entry. The moved file is then marked deleted and disappears when the fd
 * closes.
 */
function removeRecordFile(filePath: string): void {
  if (process.platform !== 'win32') {
    rmSync(filePath, { force: true });
    return;
  }
  const aside = `${filePath}.${randomUUID()}.removed`;
  try {
    renameSync(filePath, aside);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw error;
  }
  rmSync(aside, { force: true });
}

function createRecord(
  options: DurableKnowledgeWriterLeaseOptionsV1,
  now: number
): DurableKnowledgeWriterLeaseRecordV1 {
  return {
    version: 1,
    ownerId: options.ownerId ?? `pid-${process.pid}`,
    token: options.token ?? randomUUID(),
    issuedAt: now,
    expiresAt: safeAdd(now, options.ttlMs),
  };
}

type LeaseFileHandle = {
  recordPath: string;
  recordFd: number;
};

function createLeaseFile(
  leasePath: string,
  record: DurableKnowledgeWriterLeaseRecordV1,
  publication: 'auto' | 'symlink' | 'hardlink' = 'auto'
): LeaseFileHandle {
  const recordPath = resolve(
    `${leasePath}.${process.pid}.${record.token}.record`
  );
  if (dirname(recordPath) !== resolve(dirname(leasePath))) {
    throw new Error(
      'V5 writer lease token must stay within the lease directory.'
    );
  }
  const recordFd = openSync(recordPath, 'wx');
  try {
    writeLeaseRecord(recordFd, record);
    publishLease(recordPath, leasePath, publication);
    return { recordPath, recordFd };
  } catch (error) {
    closeSync(recordFd);
    rmSync(recordPath, { force: true });
    throw error;
  }
}

/**
 * Publish `leasePath` as an exclusive, atomic link to the private record.
 * `EEXIST` always propagates: it means another writer holds the path.
 */
function publishLease(
  recordPath: string,
  leasePath: string,
  publication: 'auto' | 'symlink' | 'hardlink'
): void {
  if (publication === 'hardlink') {
    linkSync(recordPath, leasePath);
    return;
  }
  try {
    symlinkSync(basename(recordPath), leasePath);
  } catch (error) {
    if (publication === 'symlink' || !symlinkUnavailable(error)) throw error;
    try {
      linkSync(recordPath, leasePath);
    } catch (linkError) {
      if ((linkError as NodeJS.ErrnoException).code === 'EEXIST') {
        throw linkError;
      }
      throw new Error(
        `V5 writer leases need a filesystem that supports symbolic or hard links: ${leasePath} (${(linkError as NodeJS.ErrnoException).code ?? 'unknown error'}).`
      );
    }
  }
}

function symlinkUnavailable(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException).code;
  return (
    code === 'EPERM' ||
    code === 'EACCES' ||
    code === 'ENOSYS' ||
    code === 'ENOTSUP' ||
    code === 'EOPNOTSUPP' ||
    code === 'UNKNOWN'
  );
}

/** True when the public lease path still resolves to this owner's record. */
function publishesRecord(
  leasePath: string,
  recordPath: string,
  recordFd: number
): boolean {
  let stat;
  try {
    stat = lstatSync(leasePath, { bigint: true });
  } catch {
    return false;
  }
  if (stat.isSymbolicLink()) {
    return currentLeaseRecordPath(leasePath) === recordPath;
  }
  const own = fstatSync(recordFd, { bigint: true });
  // Both files sit in one directory, so one volume. On Windows a handle-based
  // fstat reports the volume serial in `dev` while a path-based lstat reports
  // 0, so `dev` is only compared when both sides carry one.
  const sameVolume = stat.dev === 0n || own.dev === 0n || stat.dev === own.dev;
  return sameVolume && stat.ino === own.ino && stat.nlink >= 2n;
}

/** Records in the lease directory that share an inode with a hard-linked lease. */
function hardLinkedRecordPaths(leasePath: string): string[] {
  let leaseStat;
  try {
    leaseStat = lstatSync(leasePath, { bigint: true });
  } catch {
    return [];
  }
  if (leaseStat.isSymbolicLink()) return [];
  const directory = resolve(dirname(leasePath));
  const prefix = `${basename(leasePath)}.`;
  const byInode: string[] = [];
  const byBytes: string[] = [];
  let leaseBytes: Buffer | undefined;
  for (const name of readdirSync(directory)) {
    if (!name.startsWith(prefix) || !name.endsWith('.record')) continue;
    const candidate = resolve(directory, name);
    try {
      const stat = lstatSync(candidate, { bigint: true });
      // Path stats on Windows often report `dev` as 0 while another stat of
      // the same file reports the volume serial. A zero device is not a
      // different volume. A zero inode matches every file, so it is not
      // evidence that two names are the same hard link.
      const sameVolume =
        stat.dev === 0n || leaseStat.dev === 0n || stat.dev === leaseStat.dev;
      if (!sameVolume) continue;
      if (stat.ino !== 0n && stat.ino === leaseStat.ino) {
        byInode.push(candidate);
        continue;
      }
      // The file index is missing or does not agree across the two names.
      // The private record is the other link, so it has the same bytes and
      // at least two names while the lease path is still present.
      if (stat.nlink < 2n || leaseStat.nlink < 2n) continue;
      leaseBytes ??= readFileSync(leasePath);
      if (readFileSync(candidate).equals(leaseBytes)) byBytes.push(candidate);
    } catch {
      // The record vanished while scanning; it is no longer ours to remove.
    }
  }
  return (byInode.length > 0 ? byInode : byBytes).sort();
}

function sameFiles(left: string[], right: string[]): boolean {
  return left.length === right.length && left.every((v, i) => v === right[i]);
}

function writeLeaseRecord(
  recordFd: number,
  record: DurableKnowledgeWriterLeaseRecordV1
): void {
  const bytes = Buffer.from(`${JSON.stringify(record)}\n`, 'utf8');
  ftruncateSync(recordFd, 0);
  writeSync(recordFd, bytes, 0, bytes.length, 0);
  fsyncSync(recordFd);
}

function currentLeaseRecordPath(leasePath: string): string | undefined {
  let target: string;
  try {
    target = readlinkSync(leasePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EINVAL') return undefined;
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }

  const leaseDirectory = resolve(dirname(leasePath));
  const recordPath = resolve(leaseDirectory, target);
  if (
    dirname(recordPath) !== leaseDirectory ||
    basename(recordPath) !== target
  ) {
    throw new Error(`Malformed V5 writer lease: ${leasePath}.`);
  }
  return recordPath;
}

/**
 * True when the lease that refused this writer was released before it could be
 * read. Windows reports EPERM or EBUSY while the released name is being deleted.
 */
function leaseWentAway(error: unknown): boolean {
  let code: unknown;
  try {
    code = (error as NodeJS.ErrnoException).code;
  } catch {
    return false; // The host's clock can throw anything.
  }
  if (code === 'ENOENT') return true;
  return process.platform === 'win32' && (code === 'EPERM' || code === 'EBUSY');
}

function readLeaseRecord(
  leasePath: string
): DurableKnowledgeWriterLeaseRecordV1 {
  const parsed: unknown = JSON.parse(
    new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(leasePath))
  );
  if (!isRecord(parsed))
    throw new Error(`Malformed V5 writer lease: ${leasePath}.`);
  const version = parsed.version;
  const ownerId = parsed.ownerId;
  const token = parsed.token;
  const issuedAt = parsed.issuedAt;
  const expiresAt = parsed.expiresAt;
  if (
    version !== 1 ||
    typeof ownerId !== 'string' ||
    ownerId.length === 0 ||
    typeof token !== 'string' ||
    token.length === 0 ||
    typeof issuedAt !== 'number' ||
    !Number.isSafeInteger(issuedAt) ||
    typeof expiresAt !== 'number' ||
    !Number.isSafeInteger(expiresAt) ||
    issuedAt < 0 ||
    Object.is(issuedAt, -0) ||
    expiresAt <= issuedAt
  ) {
    throw new Error(`Malformed V5 writer lease: ${leasePath}.`);
  }
  return { version: 1, ownerId, token, issuedAt, expiresAt };
}

function ownField(record: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

function snapshotOptions(
  options: DurableKnowledgeWriterLeaseOptionsV1
): DurableKnowledgeWriterLeaseOptionsV1 {
  if (!isRecord(options)) {
    throw new Error('V5 writer lease options are required.');
  }
  const ttlMs = ownField(options, 'ttlMs') as number;
  const ownerId = ownField(options, 'ownerId');
  const now = ownField(options, 'now');
  const publication = ownField(options, 'publication');
  const token = ownField(options, 'token');
  const recoverStale = ownField(options, 'recoverStale');
  validateTtl(ttlMs);
  if (ownerId !== undefined && (typeof ownerId !== 'string' || !ownerId)) {
    throw new Error('V5 writer lease owner ID must be a non-empty string.');
  }
  if (now !== undefined && typeof now !== 'function') {
    throw new Error('V5 writer lease clock must be a function.');
  }
  if (
    publication !== undefined &&
    publication !== 'auto' &&
    publication !== 'symlink' &&
    publication !== 'hardlink'
  ) {
    throw new Error(
      'V5 writer lease publication must be auto, symlink, or hardlink.'
    );
  }
  if (
    token !== undefined &&
    (typeof token !== 'string' || token.length === 0 || /[\\/\0]/.test(token))
  ) {
    throw new Error(
      'V5 writer lease token must be a non-empty filename-safe string.'
    );
  }
  if (recoverStale !== undefined && typeof recoverStale !== 'boolean') {
    throw new Error('V5 writer lease recoverStale must be a boolean.');
  }
  return {
    ttlMs,
    ...(ownerId !== undefined ? { ownerId } : {}),
    ...(now !== undefined ? { now: now as () => number } : {}),
    ...(publication !== undefined
      ? { publication: publication as 'auto' | 'symlink' | 'hardlink' }
      : {}),
    ...(token !== undefined ? { token } : {}),
    ...(recoverStale !== undefined ? { recoverStale } : {}),
  };
}

function validateTtl(ttlMs: number): void {
  if (!Number.isSafeInteger(ttlMs) || ttlMs < 1) {
    throw new Error('V5 writer lease TTL must be a positive safe integer.');
  }
}

function validateNow(now: number): number {
  if (!Number.isSafeInteger(now) || Object.is(now, -0) || now < 0) {
    throw new Error(
      'V5 writer lease clock must return a non-negative safe integer.'
    );
  }
  return now;
}

function safeAdd(left: number, right: number): number {
  if (left > Number.MAX_SAFE_INTEGER - right) {
    throw new Error('V5 writer lease expiry exceeds the safe integer range.');
  }
  return left + right;
}

function sameLease(
  left: DurableKnowledgeWriterLeaseRecordV1,
  right: DurableKnowledgeWriterLeaseRecordV1
): boolean {
  return (
    left.version === right.version &&
    left.ownerId === right.ownerId &&
    left.token === right.token &&
    left.issuedAt === right.issuedAt &&
    left.expiresAt === right.expiresAt
  );
}

function leaseConflict(
  leasePath: string,
  current: DurableKnowledgeWriterLeaseRecordV1,
  now: number
): Error {
  if (current.expiresAt <= now) {
    return new Error(
      `V5 writer lease is expired and requires explicit recovery: ${leasePath}.`
    );
  }
  return new Error(
    `V5 writer lease is already held by ${current.ownerId} until ${current.expiresAt}.`
  );
}

const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const PROMISE_THEN = Promise.prototype.then;
const ERROR_STACK = Object.getOwnPropertyDescriptor(
  Error.prototype,
  'stack'
)?.get;

function hasIntrinsicSlot(
  fn: Function | undefined,
  value: unknown,
  ...args: unknown[]
): boolean {
  if (!fn) return false;
  try {
    Reflect.apply(fn, value, args);
    return true;
  } catch {
    return false;
  }
}

function isExoticBuiltinObject(value: object): boolean {
  return (
    ArrayBuffer.isView(value) ||
    hasIntrinsicSlot(ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(DATE_VALUE_OF, value) ||
    hasIntrinsicSlot(REGEXP_SOURCE, value) ||
    hasIntrinsicSlot(MAP_SIZE, value) ||
    hasIntrinsicSlot(SET_SIZE, value) ||
    hasIntrinsicSlot(WEAK_MAP_HAS, value, {}) ||
    hasIntrinsicSlot(WEAK_SET_HAS, value, {}) ||
    hasIntrinsicSlot(STRING_VALUE_OF, value) ||
    hasIntrinsicSlot(NUMBER_VALUE_OF, value) ||
    hasIntrinsicSlot(BOOLEAN_VALUE_OF, value) ||
    hasIntrinsicSlot(BIGINT_VALUE_OF, value) ||
    hasIntrinsicSlot(SYMBOL_VALUE_OF, value) ||
    hasIntrinsicSlot(PROMISE_THEN, value) ||
    hasIntrinsicSlot(ERROR_STACK, value)
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  return !isExoticBuiltinObject(value);
}
