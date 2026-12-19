import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import test from 'node:test';
import { adoptExchangeReceipt } from '../dist/adopt.js';
import { receiptPath } from '../dist/paths.js';

test('adoptExchangeReceipt validates own input, storePath, now, and regular files', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'knolo-adopt-val-'));
  const cfg = { policy: { adopt: 'allow' } };
  const id = `sha256-${'c'.repeat(64)}`;
  const out = path.join(dir, 'adopted.v5');
  const run = (input) => () => adoptExchangeReceipt(cfg, input);
  try {
    for (const bad of [null, 'bad', []])
      await assert.rejects(run(bad), /must be an object/i);
    const proto = Object.create({
      receiptId: id,
      storePath: out,
      homeDir: dir,
    });
    await assert.rejects(run(proto), /storePath/i);
    for (const p of ['', '   ', 'bad\0.v5', 123])
      await assert.rejects(
        run({ receiptId: id, storePath: p, homeDir: dir }),
        /storePath/i
      );
    for (const n of [-0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])
      await assert.rejects(
        run({ receiptId: id, storePath: out, homeDir: dir, now: n }),
        /now must be/i
      );
    await mkdir(receiptPath(dir, id), { recursive: true });
    await assert.rejects(
      run({ receiptId: id, storePath: out, homeDir: dir, now: 1 }),
      /regular file/i
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
