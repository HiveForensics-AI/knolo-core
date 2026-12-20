import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import test from 'node:test';
import { KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1 } from '@knolo/core';
import { adoptExchangeReceipt } from '../dist/adopt.js';
import { receiptPath } from '../dist/paths.js';

test('adoptExchangeReceipt validates own config.policy.adopt, homeDir, receiptId, and bounded receipt reads', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'knolo-adopt-hardening-'));
  const id = `sha256-${'d'.repeat(64)}`;
  const out = path.join(dir, 'adopted.v5');
  try {
    const inheritedPolicy = Object.create({ adopt: 'allow' });
    await assert.rejects(
      () =>
        adoptExchangeReceipt(
          { policy: inheritedPolicy },
          { receiptId: id, storePath: out, homeDir: dir }
        ),
      /adopt is deny/i
    );
    await assert.rejects(
      () =>
        adoptExchangeReceipt(null, {
          receiptId: id,
          storePath: out,
          homeDir: dir,
        }),
      /config must be an object/i
    );

    const cfg = { policy: { adopt: 'allow' } };
    for (const badHome of ['', '   ', 'bad\0dir', 42, null]) {
      await assert.rejects(
        () =>
          adoptExchangeReceipt(cfg, {
            receiptId: id,
            storePath: out,
            homeDir: badHome,
          }),
        /homeDir must be/i
      );
    }
    for (const badId of ['', '   ', 'bad\0id', 42, undefined]) {
      await assert.rejects(
        () =>
          adoptExchangeReceipt(cfg, {
            receiptId: badId,
            storePath: out,
            homeDir: dir,
          }),
        /receiptId must be/i
      );
    }

    const rPath = receiptPath(dir, id);
    await mkdir(path.dirname(rPath), { recursive: true });
    await writeFile(
      rPath,
      Buffer.alloc(KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1 + 1, 0x61)
    );
    await assert.rejects(
      () =>
        adoptExchangeReceipt(cfg, {
          receiptId: id,
          storePath: out,
          homeDir: dir,
        }),
      /wire size limit/i
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
