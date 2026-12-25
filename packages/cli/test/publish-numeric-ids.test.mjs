import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const cliRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);
const core = await import(
  pathToFileURL(path.join(cliRoot, '../core/dist/index.js')).href
);
const { runHubLogin, runHubPublish } = await import(
  pathToFileURL(path.join(cliRoot, 'bin/registry/commands.mjs')).href
);

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

async function createPublishFixture() {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-publish-numeric-ids-'));
  const homeDir = mkdtempSync(
    path.join(tmpdir(), 'knolo-publish-numeric-ids-home-')
  );
  const env = {
    KNOLO_HUB_URL: 'https://hub.example.test',
    XDG_CONFIG_HOME: path.join(homeDir, '.config'),
  };
  await runHubLogin(['--token', 'kno_PublishToken012345678901234567890'], {
    env,
    homeDir,
    print: () => {},
  });
  const bytes = Buffer.from(
    await core.buildPack([
      { id: 'note.md', text: 'Numeric hub ID regression fixture.' },
    ])
  );
  const packPath = path.join(cwd, 'tiny.knolo');
  writeFileSync(packPath, bytes);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const pathname = `sha256/${sha256}.knolo`;
  const blobUrl = `https://blob-123.public.blob.vercel-storage.com/${pathname}`;
  return { cwd, homeDir, env, pathname, blobUrl };
}

async function runPublishWithResponses({
  verifyBody,
  draftBody,
  expectedJobPath,
  expectedReleasePath,
}) {
  const { cwd, homeDir, env, pathname, blobUrl } = await createPublishFixture();
  const calls = [];
  try {
    const result = await runHubPublish(
      [
        './tiny.knolo',
        '--slug',
        'tiny',
        '--version',
        '1.0.0',
        '--license',
        'MIT',
      ],
      {
        env,
        cwd,
        homeDir,
        pollIntervalMs: 0,
        print: () => {},
        fetchImpl: async (url) => {
          const href = String(url);
          calls.push(href);
          if (href.endsWith('/api/v1/account')) {
            return jsonResponse({ account: { handle: 'acme' } });
          }
          if (href.endsWith('/api/upload/token')) {
            return jsonResponse({ reused: true, pathname, url: blobUrl });
          }
          if (href.endsWith('/api/upload/complete')) {
            return jsonResponse({ url: blobUrl });
          }
          if (href.endsWith('/api/v1/publish/verify')) {
            return jsonResponse(verifyBody);
          }
          if (expectedJobPath && href.endsWith(expectedJobPath)) {
            return jsonResponse({ status: 'passed' });
          }
          if (href.endsWith('/api/v1/publish/drafts')) {
            return jsonResponse(draftBody);
          }
          if (expectedReleasePath && href.endsWith(expectedReleasePath)) {
            return jsonResponse({ released: true });
          }
          throw new Error(`Unexpected request: ${href}`);
        },
      }
    );
    return { result, calls };
  } finally {
    rmSync(cwd, { recursive: true, force: true });
    rmSync(homeDir, { recursive: true, force: true });
  }
}

test('hub publish accepts numeric and zero jobId and draftId responses', async () => {
  const directNumeric = await runPublishWithResponses({
    verifyBody: { jobId: 42 },
    draftBody: { draftId: 99 },
    expectedJobPath: '/api/v1/publish/jobs/42',
    expectedReleasePath: '/api/v1/publish/drafts/99/release',
  });
  assert.equal(directNumeric.result.jobId, '42');
  assert.equal(directNumeric.result.draftId, '99');
  assert.equal(
    directNumeric.calls.some((u) => u.endsWith('/api/v1/publish/jobs/42')),
    true
  );
  assert.equal(
    directNumeric.calls.some((u) =>
      u.endsWith('/api/v1/publish/drafts/99/release')
    ),
    true
  );

  const nestedZero = await runPublishWithResponses({
    verifyBody: { job: { id: 0 } },
    draftBody: { draft: { draftId: 0 } },
    expectedJobPath: '/api/v1/publish/jobs/0',
    expectedReleasePath: '/api/v1/publish/drafts/0/release',
  });
  assert.equal(nestedZero.result.jobId, '0');
  assert.equal(nestedZero.result.draftId, '0');

  const nestedJobId = await runPublishWithResponses({
    verifyBody: { job: { jobId: 7 } },
    draftBody: { draft: { id: 8 } },
    expectedJobPath: '/api/v1/publish/jobs/7',
    expectedReleasePath: '/api/v1/publish/drafts/8/release',
  });
  assert.equal(nestedJobId.result.jobId, '7');
  assert.equal(nestedJobId.result.draftId, '8');
});

test('hub publish rejects negative, non-integer, blank, and array jobId/draftId values', async () => {
  for (const verifyBody of [
    { jobId: -1 },
    { jobId: 1.5 },
    { jobId: '   ' },
    { job: ['job-1'] },
  ]) {
    await assert.rejects(
      () => runPublishWithResponses({ verifyBody, draftBody: { draftId: 1 } }),
      /Hub verify response did not include a publish job id\./
    );
  }

  for (const draftBody of [
    { draftId: -1 },
    { draftId: 1.5 },
    { draftId: '   ' },
    { draft: ['draft-1'] },
  ]) {
    await assert.rejects(
      () =>
        runPublishWithResponses({
          verifyBody: { jobId: 1 },
          draftBody,
          expectedJobPath: '/api/v1/publish/jobs/1',
        }),
      /Hub draft response did not include a draft id\./
    );
  }
});
