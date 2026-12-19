import {
  type BigIntStats,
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
    validateOptions(options);
    const clock = options.now ?? Date.now;
    const now = validateNow(clock());
    const record = createRecord(options, now);
    mkdirSync(dirname(leasePath), { recursive: true });

    const publication = options.publication ?? 'auto';
    let leaseFile: LeaseFileHandle;
    try {
      leaseFile = createLeaseFile(leasePath, record, publication);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      if (!options.recoverStale) {
        throw leaseConflict(leasePath, readLeaseRecord(leasePath), now);
      }
      recoverStaleWriterLeaseV5(leasePath, clock);
      leaseFile = createLeaseFile(leasePath, record, publication);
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

  private assertOwnership(expected = this.record): void {
    try {
      if (
        sameLease(readLeaseRecord(this.leasePath), expected) &&
        publishesRecord(this.leasePath, this.recordPath, this.recordFd)
      )
        return;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    throw new Error('V5 writer lease ownership was lost.');
  }

  assertActive(): void {
    if (this.released) throw new Error('V5 writer lease has been released.');
    this.assertOwnership();
    if (validateNow(this.clock()) >= this.record.expiresAt) {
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
      this.assertOwnership(next);
    } catch {
      throw new Error('V5 writer lease ownership was lost.');
    }
    this.record = next;
    return this.snapshot();
  }

  release(): void {
    if (this.released) return;
    try {
      this.assertOwnership();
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
  let fd: number;
  try {
    fd = openSync(leasePath, 'r');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw error;
  }

  let privatePath: string | undefined;
  // Pin the original file across the caller's clock callback. A successor
  // can reuse both the token and the timestamps, but not an open file ID.
  try {
    const original = fileIdentity(fd, leasePath);
    const bytes = readFileSync(fd);
    const record = parseLeaseRecord(leasePath, bytes.toString('utf8'));
    const recordPath = currentLeaseRecordPath(leasePath);
    const currentNow = validateNow(typeof now === 'function' ? now() : now);
    if (currentNow < record.expiresAt) {
      throw new Error(
        `V5 writer lease is still active until ${record.expiresAt}.`
      );
    }

    privatePath =
      recordPath ??
      hardLinkedRecordPath(leasePath, record.token, original, bytes);
    if (
      currentLeaseRecordPath(leasePath) !== recordPath ||
      !matchesRecord(recordPath ?? leasePath, original, 1n, bytes) ||
      (!recordPath &&
        privatePath !==
          hardLinkedRecordPath(leasePath, record.token, original, bytes))
    ) {
      throw new Error('V5 writer lease changed during stale recovery.');
    }

    try {
      unlinkSync(leasePath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
      throw error;
    }
  } finally {
    closeSync(fd);
  }
  if (privatePath) removeRecordFile(privatePath);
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
  if (!stat.isFile()) return false;
  const own = fstatSync(recordFd, { bigint: true });
  // Both files sit in one directory, so one volume. On Windows a handle-based
  // fstat reports the volume serial in `dev` while a path-based lstat reports
  // 0, so `dev` is only compared when both sides carry one.
  const sameVolume = stat.dev === 0n || own.dev === 0n || stat.dev === own.dev;
  return (
    sameVolume && stat.ino !== 0n && stat.ino === own.ino && stat.nlink >= 2n
  );
}

function fileIdentity(fd: number, leasePath: string): BigIntStats {
  const stat = fstatSync(fd, { bigint: true });
  if (!stat.isFile()) {
    throw new Error(`Malformed V5 writer lease: ${leasePath}.`);
  }
  return stat;
}

function matchesRecord(
  candidatePath: string,
  original: BigIntStats,
  minNlink: bigint,
  bytes: Buffer
): boolean {
  let stat: BigIntStats;
  try {
    stat = lstatSync(candidatePath, { bigint: true });
  } catch {
    return false;
  }
  if (!stat.isFile() || stat.nlink < minNlink) return false;
  // Path stats on Windows often report `dev` as 0 while a handle stat of the
  // same file reports the volume serial. A zero device is not a different
  // volume. A zero inode matches every file, so it is not evidence that two
  // names are the same file.
  const sameVolume =
    stat.dev === 0n || original.dev === 0n || stat.dev === original.dev;
  if (!sameVolume) return false;
  if (stat.ino !== 0n && original.ino !== 0n && stat.ino !== original.ino) {
    return false;
  }
  try {
    return readFileSync(candidatePath).equals(bytes);
  } catch {
    return false;
  }
}

/** Private record in the lease directory that shares a hard link with the lease. */
function hardLinkedRecordPath(
  leasePath: string,
  token: string,
  original: BigIntStats,
  bytes: Buffer
): string | undefined {
  if (original.nlink < 2n) return undefined;
  const directory = resolve(dirname(leasePath));
  const prefix = `${basename(leasePath)}.`;
  const suffix = `.${token}.record`;
  let linked: string | undefined;
  for (const name of readdirSync(directory)) {
    if (
      !name.startsWith(prefix) ||
      !name.endsWith(suffix) ||
      !/^[0-9]+$/.test(name.slice(prefix.length, -suffix.length))
    )
      continue;
    const candidate = resolve(directory, name);
    if (
      !lstatSync(candidate, { throwIfNoEntry: false })?.isFile() ||
      !matchesRecord(candidate, original, 2n, bytes)
    )
      continue;
    if (linked) {
      throw new Error('V5 writer lease changed during stale recovery.');
    }
    linked = candidate;
  }
  return linked;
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

function readLeaseRecord(
  leasePath: string
): DurableKnowledgeWriterLeaseRecordV1 {
  return parseLeaseRecord(leasePath, readFileSync(leasePath, 'utf8'));
}

function parseLeaseRecord(
  leasePath: string,
  contents: string
): DurableKnowledgeWriterLeaseRecordV1 {
  const parsed: unknown = JSON.parse(contents);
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
    expiresAt <= issuedAt
  ) {
    throw new Error(`Malformed V5 writer lease: ${leasePath}.`);
  }
  return { version: 1, ownerId, token, issuedAt, expiresAt };
}

function validateOptions(options: DurableKnowledgeWriterLeaseOptionsV1): void {
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    throw new Error('V5 writer lease options are required.');
  }
  validateTtl(options.ttlMs);
  if (
    options.ownerId !== undefined &&
    (typeof options.ownerId !== 'string' || !options.ownerId)
  ) {
    throw new Error('V5 writer lease owner ID must be a non-empty string.');
  }
  if (options.now !== undefined && typeof options.now !== 'function') {
    throw new Error('V5 writer lease clock must be a function.');
  }
  if (
    options.publication !== undefined &&
    options.publication !== 'auto' &&
    options.publication !== 'symlink' &&
    options.publication !== 'hardlink'
  ) {
    throw new Error(
      'V5 writer lease publication must be auto, symlink, or hardlink.'
    );
  }
  if (
    options.token !== undefined &&
    (typeof options.token !== 'string' ||
      options.token.length === 0 ||
      /[\\/\0]/.test(options.token))
  ) {
    throw new Error(
      'V5 writer lease token must be a non-empty filename-safe string.'
    );
  }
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
