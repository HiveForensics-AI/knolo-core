import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildPack } from '@knolo/core';

const routePath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../template/app/api/chat/route.js'
);

test('chat route resolves pack path per request, requires own message, and returns JSON errors for corrupt or directory packs', async () => {
  const dirA = mkdtempSync(path.join(tmpdir(), 'create-knolo-route-a-'));
  const dirB = mkdtempSync(path.join(tmpdir(), 'create-knolo-route-b-'));
  const dirCorrupt = mkdtempSync(
    path.join(tmpdir(), 'create-knolo-route-corrupt-')
  );
  const dirIsDir = mkdtempSync(path.join(tmpdir(), 'create-knolo-route-dir-'));
  const previousCwd = process.cwd();

  try {
    mkdirSync(path.join(dirA, 'dist'));
    const packA = await buildPack([
      { id: 'a.md', text: 'Alpha knowledge pack passage for testing.' },
    ]);
    writeFileSync(path.join(dirA, 'dist', 'knowledge.knolo'), packA);

    mkdirSync(path.join(dirB, 'dist'));
    const packB = await buildPack([
      { id: 'b.md', text: 'Bravo knowledge pack passage after cwd change.' },
    ]);
    writeFileSync(path.join(dirB, 'dist', 'knowledge.knolo'), packB);

    mkdirSync(path.join(dirCorrupt, 'dist'));
    writeFileSync(
      path.join(dirCorrupt, 'dist', 'knowledge.knolo'),
      'not-a-valid-knolo-pack'
    );

    mkdirSync(path.join(dirIsDir, 'dist', 'knowledge.knolo'), {
      recursive: true,
    });

    process.chdir(dirA);
    const { POST } = await import(
      `${pathToFileURL(routePath).href}?route-errors=1`
    );

    const resA = await POST(
      new Request('http://localhost/api/chat', {
        method: 'POST',
        body: JSON.stringify({ message: 'Alpha' }),
      })
    );
    assert.equal(resA.status, 200);
    const payloadA = await resA.json();
    assert.match(payloadA.hits[0].snippet, /Alpha/);

    // Switching cwd after module import should read the current cwd pack.
    process.chdir(dirB);
    const resB = await POST(
      new Request('http://localhost/api/chat', {
        method: 'POST',
        body: JSON.stringify({ message: 'Bravo' }),
      })
    );
    assert.equal(resB.status, 200);
    const payloadB = await resB.json();
    assert.equal(payloadB.hits.length, 1);
    assert.match(payloadB.hits[0].snippet, /Bravo/);

    // Corrupt pack file must return structured 500 JSON rather than throwing.
    process.chdir(dirCorrupt);
    const corruptRes = await POST(
      new Request('http://localhost/api/chat', {
        method: 'POST',
        body: JSON.stringify({ message: 'anything' }),
      })
    );
    assert.equal(corruptRes.status, 500);
    const corruptPayload = await corruptRes.json();
    assert.match(corruptPayload.error, /Failed to load knowledge pack/);

    // Directory at dist/knowledge.knolo must return structured 500 JSON rather than throwing EISDIR.
    process.chdir(dirIsDir);
    const dirRes = await POST(
      new Request('http://localhost/api/chat', {
        method: 'POST',
        body: JSON.stringify({ message: 'anything' }),
      })
    );
    assert.equal(dirRes.status, 500);
    const dirPayload = await dirRes.json();
    assert.match(dirPayload.error, /Failed to load knowledge pack/);

    // Non-own inherited message on prototype must not satisfy message validation.
    const inheritedReq = {
      async json() {
        return Object.create({ message: 'inherited' });
      },
    };
    const inheritedRes = await POST(inheritedReq);
    assert.equal(inheritedRes.status, 400);
    assert.deepEqual(await inheritedRes.json(), {
      error: 'message is required',
    });
  } finally {
    process.chdir(previousCwd);
    rmSync(dirA, { recursive: true, force: true });
    rmSync(dirB, { recursive: true, force: true });
    rmSync(dirCorrupt, { recursive: true, force: true });
    rmSync(dirIsDir, { recursive: true, force: true });
  }
});
