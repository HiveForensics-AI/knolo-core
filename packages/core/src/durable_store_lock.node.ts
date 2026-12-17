import { closeSync, mkdirSync, openSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { writeFileDurablySync } from './durable_write.node.js';
import {
  DurableKnowledgeWriterLeaseV5,
  type DurableKnowledgeWriterLeaseOptionsV1,
  type DurableKnowledgeWriterLeaseRecordV1,
} from './knowledge_lease_v5.node.js';

export type DurableKnowledgeStoreOptionsV5 = {
  lease?: DurableKnowledgeWriterLeaseOptionsV1;
};

/** Shared ownership lifecycle for the Node durable sidecar stores. */
export class DurableKnowledgeStoreLockV5 {
  private closed = false;

  private constructor(
    private readonly filePath: string,
    private readonly lease?: DurableKnowledgeWriterLeaseV5
  ) {}

  static acquire(
    filePath: string,
    label: string,
    options: DurableKnowledgeStoreOptionsV5
  ): DurableKnowledgeStoreLockV5 {
    const lockPath = `${filePath}.lock`;
    mkdirSync(dirname(filePath), { recursive: true });
    if (options.lease) {
      return new DurableKnowledgeStoreLockV5(
        filePath,
        DurableKnowledgeWriterLeaseV5.acquire(lockPath, options.lease)
      );
    }
    let created = false;
    try {
      const fd = openSync(lockPath, 'wx');
      created = true;
      try {
        writeFileSync(fd, `${process.pid}\n`, 'utf8');
      } finally {
        closeSync(fd);
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST')
        throw new Error(`${label} is already locked: ${filePath}.`);
      if (created) rmSync(lockPath, { force: true });
      throw error;
    }
    return new DurableKnowledgeStoreLockV5(filePath);
  }

  assertActive(): void {
    if (this.closed) throw new Error('V5 durable store lock is closed.');
    this.lease?.assertActive();
  }

  renew(ttlMs?: number): DurableKnowledgeWriterLeaseRecordV1 {
    this.assertActive();
    if (!this.lease) throw new Error('V5 durable store has no writer lease.');
    return this.lease.renew(ttlMs);
  }

  write(bytes: Uint8Array): void {
    this.assertActive();
    // Check again after staging and flushing, immediately before publication.
    writeFileDurablySync(this.filePath, bytes, () => this.assertActive());
  }

  release(): void {
    if (this.closed) return;
    try {
      if (this.lease) this.lease.release();
      else rmSync(`${this.filePath}.lock`, { force: true });
    } finally {
      this.closed = true;
    }
  }
}
