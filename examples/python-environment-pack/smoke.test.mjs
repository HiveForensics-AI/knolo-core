import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { receipt, runDemo } from './run.mjs';

test('pack builds reproducibly, retrieves over MCP and verifies/cites offline', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-python-env-'));
  try {
    const first = await runDemo(path.join(dir, 'first'));
    const second = await runDemo(path.join(dir, 'second'));
    assert.equal(first.report.pin.sha256, second.report.pin.sha256);
    assert.equal(first.report.pin.stateRoot, second.report.pin.stateRoot);
    assert.equal(first.report.modelCalled, false);
    const committed = JSON.parse(
      await readFile(new URL('./fixture/pin.json', import.meta.url), 'utf8')
    );
    assert.equal(first.report.pin.sha256, committed.sha256);
    assert.equal(first.report.pin.stateRoot, committed.stateRoot);
    await assert.rejects(runDemo(first.output), { code: 'EEXIST' });

    const modified = JSON.parse(await readFile(first.bundle, 'utf8'));
    modified.receipt.query = 'FROM chunk SEARCH "different" LIMIT 5';
    const badBundle = path.join(dir, 'modified.receipt.json');
    await writeFile(badBundle, JSON.stringify(modified));
    for (const action of ['verify', 'cite']) {
      receipt([action, badBundle, '--pack', first.image], {
        expectFailure: true,
      });
    }

    const bytes = await readFile(first.image);
    bytes[bytes.length - 1] ^= 1;
    const badImage = path.join(dir, 'modified.v5');
    await writeFile(badImage, bytes);
    for (const action of ['verify', 'cite']) {
      receipt([action, first.bundle, '--pack', badImage], {
        expectFailure: true,
      });
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('committed receipt verifies and cites against the committed pack', () => {
  const fixture = new URL('./fixture/', import.meta.url);
  const image = fileURLToPath(new URL('files.v5', fixture));
  const bundle = fileURLToPath(new URL('query.receipt.json', fixture));
  assert.equal(receipt(['verify', bundle, '--pack', image]).ok, true);
  assert.equal(
    receipt(['cite', bundle, '--pack', image]).version,
    'knolo-verified-answer-v1'
  );
});
