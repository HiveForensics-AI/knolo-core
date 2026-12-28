import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { downloadBlobToTemp } from '../bin/registry/artifacts.mjs';

const url = 'https://example.test/pack.knolo';

async function directory(t) {
  const dir = await mkdtemp(path.join(tmpdir(), 'knolo-size-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

for (const headers of [{}, { 'content-length': '3' }]) {
  test(`stop at the first excess chunk with headers ${JSON.stringify(headers)}`, async (t) => {
    const tempDir = await directory(t);
    let cancelled = false;
    let pulls = 0;
    const body = new ReadableStream({
      pull(controller) {
        // A finite tail keeps the regression test deterministic even without cancellation.
        if (++pulls > 128) controller.close();
        else controller.enqueue(Uint8Array.of(1, 2));
      },
      cancel() {
        cancelled = true;
      },
    });
    await assert.rejects(
      downloadBlobToTemp(url, {
        tempDir,
        expectedSize: 3,
        fetchImpl: async () => new Response(body, { headers }),
      }),
      /Artifact body length .* does not match manifest sizeBytes 3/
    );
    assert.equal(cancelled, true);
    assert.ok(pulls < 128);
    assert.deepEqual(await readdir(tempDir), []);
  });
}

test('a short body still fails at EOF and leaves no temporary file', async (t) => {
  const tempDir = await directory(t);
  await assert.rejects(
    downloadBlobToTemp(url, {
      tempDir,
      expectedSize: 4,
      fetchImpl: async () => new Response('abc'),
    }),
    /Artifact body length 3 does not match manifest sizeBytes 4/
  );
  assert.deepEqual(await readdir(tempDir), []);
});

test('exact and unspecified sizes allow complete downloads', async (t) => {
  const tempDir = await directory(t);
  for (const expectedSize of [3, 0]) {
    const result = await downloadBlobToTemp(url, {
      tempDir,
      expectedSize,
      fetchImpl: async () => new Response('abc'),
    });
    assert.equal(result.sizeBytes, 3);
    assert.equal(await readFile(result.tempPath, 'utf8'), 'abc');
  }
});
