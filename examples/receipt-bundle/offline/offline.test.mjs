import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { checkFiles } from './worker.mjs';

const fixture = (file) =>
  readFileSync(
    new URL('../../windows-node-ci-pack/verification/' + file, import.meta.url)
  );
const raw = fixture('search.receipt.json');
const bundle = JSON.parse(raw);
const image = new Blob([fixture('skills.v5')]);
const query = new Blob([raw]);

test('check a mixed selection in order, with no claim of evidence tool replay', async () => {
  const type = 'knolo-mcp-evidence-receipt-v1';
  const evidence = {
    ...bundle,
    type,
    redacted: { caller: true },
    receipt: {
      version: type,
      receiptId: 'er_0123456789abcdef01234567',
      createdAt: '2026-12-01T00:00:00.000Z',
      imageId: 'skills',
      byteSha256: bundle.pack.byteSha256,
      stateRoot: bundle.pack.stateRoot,
      tool: 'knolo_kite_verify',
      graphSha256: null,
      outcome: { ok: true, status: 'SATISFIED', code: 'ok' },
    },
  };
  const { rows } = await checkFiles(image, [
    query,
    new Blob([Uint8Array.of(0xff)]),
    new Blob([JSON.stringify(evidence)]),
    new Blob(['{"version":"knolo-receipt-export-manifest-v1"}']),
    new Blob(['\uFEFF', raw]),
    new Blob([fixture('search.cite.json')]),
  ]);
  assert.deepEqual(rows[0].report, JSON.parse(fixture('search.verify.json')));
  assert.match(rows[1].error, /UTF-8/);
  assert.equal(rows[2].report.integrity, 'record-and-pins');
  assert.equal(rows[2].report.toolReplayed, false);
  assert.match(rows[3].error, /index/);
  assert.deepEqual(rows[4], rows[0]);
  assert.match(rows[5].error, /citation/);
  const changed = await checkFiles(new Blob([image, 'x']), [query]);
  assert.match(changed.rows[0].error, /edition/);
});

test('the right receipt and image can still be the wrong edition for a reader', async () => {
  const ok = await checkFiles(image, [query], bundle.pack.byteSha256);
  assert.deepEqual(
    ok.rows[0].report,
    JSON.parse(fixture('search.verify.json'))
  );
  const mismatch = await checkFiles(image, [query], '0'.repeat(64));
  assert.match(mismatch.rows[0].error, /differs/);
  assert.ok(!mismatch.rows[0].report);
  assert.match((await checkFiles(image, [query], '123')).error, /64 lowercase/);
});

test('check the selection limits before reading any bytes', async () => {
  const large = { size: 33 * 1024 * 1024 };
  assert.match((await checkFiles(large, [query])).error, /image over/i);
  assert.match((await checkFiles(image, [large])).error, /16 MiB/);
  assert.match(
    (await checkFiles(image, Array(33).fill(query))).error,
    /32 bundles/
  );
});

test('the generated document includes the worker and permits its own UI script', () => {
  const page = readFileSync(
    new URL('dist/check.html', import.meta.url),
    'utf8'
  );
  assert.doesNotMatch(page, /<script[^>]+src=|KNOLO_(?:LICENSE|APP_HASH)/i);
  const script = page.match(/<script>([\s\S]+?)<\/script>/)[1];
  const hash = createHash('sha256').update(script).digest('base64');
  assert.ok(page.includes("script-src 'sha256-" + hash + "'"));
  const engine = page.match(/<script id="engine"[^>]*>([\s\S]+?)<\/script>/)[1];
  assert.ok(engine.includes('knolo-receipt-bundle-v1'));
  assert.ok(!engine.includes('KNOLO_WORKER'));
  assert.ok(!page.includes(bundle.receipt.receiptId));
});
