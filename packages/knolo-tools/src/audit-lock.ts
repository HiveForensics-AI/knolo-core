import { createHash, randomUUID } from 'node:crypto';
import {
  lstat,
  mkdir,
  open,
  readFile,
  readdir,
  readlink,
  realpath,
  rename,
  unlink,
  writeFile,
} from 'node:fs/promises';
import { hostname } from 'node:os';
import * as path from 'node:path';
import { performance } from 'node:perf_hooks';

export const DEFAULT_AUDIT_LOCK_WAIT_MS = 10_000;
const PARTICIPANT =
  /^\.knolo-audit-([a-f0-9]{64})-([1-9][0-9]{0,9})-([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})\.lock$/u;
const POLL_MS = 10;

export class AuditLockTimeoutError extends Error {
  constructor(directory: string, waitMs: number, participant?: string) {
    super(
      `Timed out after ${waitMs} ms waiting for receipt retention in ${directory}.${participant ? ` Waiting for ${participant}.` : ''}`
    );
    this.name = 'AuditLockTimeoutError';
  }
}

let identity: Promise<string> | undefined;
function hostIdentity(): Promise<string> {
  identity ??= (async () => {
    // PIDs from a Linux container or WSL namespace cannot establish whether
    // a writer in another namespace is dead. Keep their identities separate.
    let namespace = '';
    if (process.platform === 'linux') {
      try {
        namespace = await readlink('/proc/self/ns/pid');
      } catch (error) {
        if (
          !['ENOENT', 'EACCES'].includes(
            (error as NodeJS.ErrnoException).code ?? ''
          )
        )
          throw error;
        namespace = 'unavailable';
      }
    }
    return createHash('sha256')
      .update(`${hostname()}\0${process.platform}\0${namespace}`)
      .digest('hex');
  })();
  return identity;
}

async function afterWindowsReadersClose<T>(
  operation: () => Promise<T>
): Promise<T> {
  const deadline = performance.now() + 1_000;
  while (true) {
    try {
      return await operation();
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      // Windows may briefly deny deletion while another waiter closes its
      // read handle. There are no new readers after the marker is removed.
      if (
        process.platform !== 'win32' ||
        !['EPERM', 'EBUSY'].includes(code ?? '') ||
        performance.now() >= deadline
      )
        throw error;
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
  }
}

async function remove(file: string): Promise<void> {
  try {
    await afterWindowsReadersClose(() => unlink(file));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}

function processExists(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // Permission errors and reused PIDs are treated as live. Neither a
    // timestamp nor a delayed writer is evidence that ownership has ended.
    return (error as NodeJS.ErrnoException).code !== 'ESRCH';
  }
}

async function ticket(
  directory: string,
  name: string,
  host: string
): Promise<bigint | null | undefined> {
  const registration = name.replace(/\.(?:ready|preparing)$/u, '');
  const match = PARTICIPANT.exec(registration);
  if (!match) return undefined;
  const file = path.join(directory, registration);
  if (match[1] === host && !processExists(Number(match[2]))) {
    // A participant name is unique for one acquisition and is never reused.
    // Concurrent recovery therefore cannot delete a successor's ownership.
    await remove(file);
    await remove(`${file}.ready`);
    await remove(`${file}.preparing`);
    return undefined;
  }
  // Recovery may itself have been interrupted after removing the marker.
  // Sweep its dead owner's siblings, but count only registration records.
  if (name !== registration) return undefined;
  let text: string;
  try {
    if (!(await afterWindowsReadersClose(() => lstat(file))).isFile())
      throw new Error(`Invalid audit participant: ${file}.`);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
  try {
    text = await afterWindowsReadersClose(() =>
      readFile(`${file}.ready`, 'utf8')
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
  if (!/^1:[1-9][0-9]{0,63}\n$/u.test(text)) {
    throw new Error(`Invalid audit ticket: ${file}.`);
  }
  return BigInt(text.slice(2).trimEnd());
}

/**
 * Filesystem form of bakery ordering: register before choosing, publish the
 * ticket atomically, then wait for earlier tickets. A participant arriving
 * after our peer scan must observe our published ticket and choose a later
 * one. Each writer removes only its unique record; there is no reusable lock
 * pathname to unlink during abandoned-owner recovery.
 *
 * Requires a local filesystem with coherent directory listings and atomic
 * same-directory rename. There is no lease expiry or runtime network I/O.
 */
export async function withAuditDirectoryLock<T>(
  auditDir: string,
  work: () => Promise<T>,
  { waitMs = DEFAULT_AUDIT_LOCK_WAIT_MS }: { waitMs?: number } = {}
): Promise<T> {
  if (!Number.isFinite(waitMs) || waitMs < 0)
    throw new Error('Audit lock wait must be a finite non-negative number.');
  const deadline = performance.now() + waitMs;
  await mkdir(auditDir, { recursive: true, mode: 0o700 });
  const directory = await realpath(auditDir);
  const host = await hostIdentity();
  const name = `.knolo-audit-${host}-${process.pid}-${randomUUID()}.lock`;
  const file = path.join(directory, name);
  const ready = `${file}.ready`;
  const preparing = `${file}.preparing`;
  let blocking: string | undefined;
  const checkTime = () => {
    if (performance.now() >= deadline)
      throw new AuditLockTimeoutError(directory, waitMs, blocking);
  };
  let registered = false;
  let failed = false;
  let failure: unknown;
  try {
    checkTime();
    const handle = await open(file, 'wx', 0o600);
    registered = true;
    await handle.close();
    let maximum = 0n;
    for (const peer of await readdir(directory)) {
      checkTime();
      if (!peer.startsWith('.knolo-audit-')) continue;
      const value = await ticket(directory, peer, host);
      if (value !== undefined && value !== null && value > maximum)
        maximum = value;
    }
    const own = maximum + 1n;
    if (own.toString().length > 64)
      throw new Error('Audit ticket counter exhausted.');
    await writeFile(preparing, `1:${own}\n`, { flag: 'wx', mode: 0o600 });
    // Publish at a new pathname. Replacing the registration marker instead
    // can fail on Windows while another process is reading that marker.
    await rename(preparing, ready);
    for (const peer of (await readdir(directory)).sort()) {
      if (peer === name || !PARTICIPANT.test(peer)) continue;
      blocking = peer;
      while (true) {
        checkTime();
        const value = await ticket(directory, peer, host);
        if (
          value === undefined ||
          (value !== null && (value > own || (value === own && peer > name)))
        )
          break;
        await new Promise((resolve) =>
          setTimeout(
            resolve,
            Math.min(POLL_MS, Math.max(1, deadline - performance.now()))
          )
        );
      }
      blocking = undefined;
    }
    checkTime();
    return await work();
  } catch (error) {
    failed = true;
    failure = error;
    throw error;
  } finally {
    if (registered) {
      const errors: unknown[] = [];
      for (const ownFile of [file, ready, preparing]) {
        try {
          await remove(ownFile);
        } catch (error) {
          errors.push(error);
        }
      }
      if (errors.length)
        throw new AggregateError(
          failed ? [failure, ...errors] : errors,
          'Failed to release an audit ticket.'
        );
    }
  }
}
