import fs from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import path from 'node:path';

const fixtures = JSON.parse(
  readFileSync(process.env.KNOLO_TEST_REGISTRY_FIXTURE, 'utf8')
);
const released = new Promise((resolve) => {
  process.once('message', () => {
    process.disconnect();
    resolve();
  });
});

globalThis.fetch = async (url) => {
  const requested = String(url);
  const metadata = fixtures.find((entry) => entry.metadataUrl === requested);
  if (metadata) {
    return new Response(JSON.stringify(metadata.manifest), {
      headers: { 'content-type': 'application/json' },
    });
  }
  const artifact = fixtures.find((entry) => entry.manifest.url === requested);
  if (!artifact) throw new Error(`Unexpected fixture URL ${requested}.`);
  // Each CLI has already performed its preliminary lockfile validation.
  // Release downloads together to exercise the final installation boundary.
  process.send('download-ready');
  await released;
  return new Response(Buffer.from(artifact.base64, 'base64'), {
    headers: { 'content-length': String(artifact.manifest.sizeBytes) },
  });
};

if (process.env.KNOLO_TEST_FAIL_COMMIT === '1') {
  const rename = fs.rename;
  let failed = false;
  fs.rename = async (source, destination) => {
    if (
      failed &&
      process.env.KNOLO_TEST_FAIL_ROLLBACK === '1' &&
      path.basename(String(destination)) === 'knolo.lock.json' &&
      String(source).includes('.backup-')
    ) {
      throw Object.assign(new Error('Injected lockfile rollback failure.'), {
        code: 'EACCES',
      });
    }
    if (
      !failed &&
      path.basename(String(destination)) === 'knolo.lock.json' &&
      String(source).includes('.tmp-')
    ) {
      failed = true;
      throw Object.assign(new Error('Injected lockfile commit failure.'), {
        code: 'EIO',
      });
    }
    return rename(source, destination);
  };
  syncBuiltinESMExports();
}
