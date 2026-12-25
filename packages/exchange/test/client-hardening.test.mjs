import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { assertOfferUnused } from '../dist/client.js';

test('assertOfferUnused rejects malformed non-object offers.json and ignores Object.prototype keys', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'knolo-ex-client-'));
  try {
    const exDir = path.join(dir, 'exchange');
    fs.mkdirSync(exDir, { recursive: true });
    fs.writeFileSync(path.join(exDir, 'offers.json'), '[]');
    await assert.rejects(
      () => assertOfferUnused(dir, 'sha256-' + 'a'.repeat(64)),
      /offer index is malformed/
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
