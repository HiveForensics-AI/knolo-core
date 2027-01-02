// Offline smoke for the receipt-bundle example. `verify.mjs` is the Node
// twin of the browser check page: it drives the workspace build of
// `verifyKnoloReceiptBundleV1` over a portable receipt bundle and its pinned
// V5 image. The example takes its two file arguments from the user, so the
// generic pack-verification sweep skips it, and nothing else in CI exercised
// it — the committed cross-example fixture pair
// (examples/ci-receipt-verify/query.receipt.json pinned to
// examples/glama/demo.v5) is exactly the input the README tells a user to
// feed it, and a core change that broke bundle verification would only
// surface in a user's checkout.
//
// The smoke runs the verifier three times, all offline:
//   1. against the committed fixture pair — must exit 0 and report ok:true
//      with the receipt id, byte digest, state root, principal, redaction
//      and integrity mode the fixture records;
//   2. against a copy of the bundle with a wrong state root — must fail
//      (non-zero exit), so a bundle that claims a different image cannot
//      verify;
//   3. against a byte-flipped copy of the image — must fail, so the pinned
//      image cannot be swapped underneath a valid receipt.
//
// Usage: node examples/receipt-bundle/smoke.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const node = process.execPath;
const verifier = path.join(here, 'verify.mjs');
const bundlePath = path.join(
  repoRoot,
  'examples/ci-receipt-verify/query.receipt.json'
);
const imagePath = path.join(repoRoot, 'examples/glama/demo.v5');

test('the receipt-bundle verifier accepts the CI fixture and rejects tampering', async () => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'knolo-receipt-smoke-'));
  try {
    // 1. The committed fixture pair must verify.
    const good = spawnSync(node, [verifier, bundlePath, imagePath], {
      cwd: repoRoot,
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
    });
    assert.equal(
      good.status,
      0,
      `valid fixture must exit 0\nstdout:\n${good.stdout}\nstderr:\n${good.stderr}`
    );
    const report = JSON.parse(good.stdout);
    assert.equal(report.ok, true, 'report must be ok');
    assert.equal(
      report.version,
      'knolo-receipt-bundle-v1',
      'bundle version must match'
    );
    assert.equal(
      report.type,
      'openclaw-knolo-query-v1',
      'bundle type must match'
    );
    assert.equal(
      report.receiptId,
      'qr_0cd21cc7fe024d3f8e9e9138',
      'receipt id must match the committed bundle'
    );
    // The image pins must agree with the Glama example the fixture uses.
    const pins = JSON.parse(
      await readFile(path.join(repoRoot, 'examples/glama/pins.json'), 'utf8')
    );
    assert.equal(report.byteSha256, pins.sha256, 'byte digest must match pins');
    assert.equal(
      report.stateRoot,
      pins.stateRoot,
      'state root must match pins'
    );
    assert.equal(report.principal, 'mcp:reader', 'principal must be recorded');
    assert.equal(
      report.redactedCaller,
      true,
      'the fixture must keep its caller redacted'
    );
    assert.equal(
      report.integrity,
      'record-and-replay',
      'integrity mode must be recorded'
    );
    assert.equal(report.decision, 'allow', 'fixture decision must be allow');

    // 2. A bundle claiming a different state root must not verify.
    const bundle = JSON.parse(await readFile(bundlePath, 'utf8'));
    bundle.stateRoot = `sha256-${'0'.repeat(64)}`;
    const wrongRoot = path.join(tmp, 'wrong-root.receipt.json');
    await writeFile(wrongRoot, `${JSON.stringify(bundle, null, 2)}\n`);
    const badBundle = spawnSync(node, [verifier, wrongRoot, imagePath], {
      cwd: repoRoot,
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
    });
    assert.notEqual(
      badBundle.status,
      0,
      'a bundle with a wrong state root must fail verification'
    );

    // 3. A byte-flipped image must not verify against the valid bundle.
    const image = await readFile(imagePath);
    image[image.length - 1] ^= 0x01;
    const wrongImage = path.join(tmp, 'wrong-image.v5');
    await writeFile(wrongImage, image);
    const badImage = spawnSync(node, [verifier, bundlePath, wrongImage], {
      cwd: repoRoot,
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
    });
    assert.notEqual(
      badImage.status,
      0,
      'a modified image must fail verification'
    );
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});
