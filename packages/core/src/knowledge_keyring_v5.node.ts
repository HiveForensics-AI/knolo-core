import { readFileSync } from 'node:fs';
import {
  DurableKnowledgeStoreLockV5,
  type DurableKnowledgeStoreOptionsV5,
} from './durable_store_lock.node.js';
import {
  applyKnowledgeKeyRotationV5,
  applyKnowledgeKeyRotationV5Async,
  authorityKeyringRootV1,
  deserializeAuthorityKeyringV1,
  serializeAuthorityKeyringV1,
  type KnowledgeAuthorityKeyringV1,
  type KnowledgeKeyRotationRecordV1,
  type KnowledgeKeyRotationVerificationOptionsV1,
  type KnowledgeKeyRotationAsyncVerificationOptionsV1,
} from './knowledge_key_rotation_v5.js';

export class DurableAuthorityKeyringStoreV5 {
  private closed = false;

  private constructor(
    private readonly lock: DurableKnowledgeStoreLockV5,
    private current: KnowledgeAuthorityKeyringV1
  ) {}

  static open(
    filePath: string,
    initial?: KnowledgeAuthorityKeyringV1,
    options: DurableKnowledgeStoreOptionsV5 = {}
  ): DurableAuthorityKeyringStoreV5 {
    const lock = DurableKnowledgeStoreLockV5.acquire(
      filePath,
      'V5 authority keyring',
      options
    );
    try {
      const keyring = deserializeAuthorityKeyringV1(
        new Uint8Array(readFileSync(filePath))
      );
      return new DurableAuthorityKeyringStoreV5(lock, keyring);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT' || !initial) {
        lock.release();
        throw error;
      }
      try {
        const store = new DurableAuthorityKeyringStoreV5(
          lock,
          cloneKeyring(initial)
        );
        store.persist();
        return store;
      } catch (initialError) {
        lock.release();
        throw initialError;
      }
    }
  }

  snapshot(): KnowledgeAuthorityKeyringV1 {
    this.assertOpen();
    return cloneKeyring(this.current);
  }

  get root(): string {
    this.assertOpen();
    return authorityKeyringRootV1(this.current);
  }

  appendRotation(
    record: KnowledgeKeyRotationRecordV1,
    options: KnowledgeKeyRotationVerificationOptionsV1
  ): KnowledgeAuthorityKeyringV1 {
    this.assertOpen();
    const next = applyKnowledgeKeyRotationV5(this.current, record, options);
    this.persist(next);
    this.current = next;
    return this.snapshot();
  }

  async appendRotationAsync(
    record: KnowledgeKeyRotationRecordV1,
    options: KnowledgeKeyRotationAsyncVerificationOptionsV1
  ): Promise<KnowledgeAuthorityKeyringV1> {
    this.assertOpen();
    const next = await applyKnowledgeKeyRotationV5Async(
      this.current,
      record,
      options
    );
    this.persist(next);
    this.current = next;
    return this.snapshot();
  }

  renewLease(ttlMs?: number) {
    this.assertOpen();
    return this.lock.renew(ttlMs);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.lock.release();
  }

  private persist(keyring: KnowledgeAuthorityKeyringV1 = this.current): void {
    this.lock.write(serializeAuthorityKeyringV1(keyring));
  }

  private assertOpen(): void {
    if (this.closed) throw new Error('V5 authority keyring is closed.');
    this.lock.assertActive();
  }
}

function cloneKeyring(
  keyring: KnowledgeAuthorityKeyringV1
): KnowledgeAuthorityKeyringV1 {
  return {
    version: 1,
    sequence: keyring.sequence,
    keys: keyring.keys.map((key) => ({
      ...key,
      publicKey: new Uint8Array(key.publicKey),
    })),
    rotations: keyring.rotations.map((record) => ({
      ...record,
      publicKey: new Uint8Array(record.publicKey),
      signature: new Uint8Array(record.signature),
    })),
  };
}
