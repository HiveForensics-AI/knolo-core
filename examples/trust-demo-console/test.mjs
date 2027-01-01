import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { startTrustDemo } from './server.mjs';

function requestWithHost(url, host) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const req = http.request(
      {
        hostname: parsed.hostname,
        port: parsed.port,
        path: parsed.pathname,
        method: 'GET',
        headers: { host },
      },
      (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode));
      }
    );
    req.on('error', reject);
    req.end();
  });
}

const here = path.dirname(fileURLToPath(import.meta.url));
const packPath = path.resolve(
  here,
  '../legal-starter-pack/verification/skills.v5'
);

test('trust demo passes, fails on answer or receipt edits, and resets', async (t) => {
  const before = createHash('sha256')
    .update(readFileSync(packPath))
    .digest('hex');
  const demo = await startTrustDemo({ pack: packPath, port: 0 });
  t.after(() => demo.close());
  assert.match(demo.url, /^http:\/\/127\.0\.0\.1:\d+\/$/);

  const page = await fetch(demo.url);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /does not prove that the content is true/);
  assert.doesNotMatch(html, /<script>alert/);

  const asked = await fetch(new URL('/api/ask', demo.url), {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: demo.url.slice(0, -1),
    },
    body: JSON.stringify({
      question: 'How long do we keep closed matter files?',
    }),
  });
  assert.equal(asked.status, 200);
  const pass = await asked.json();
  assert.equal(pass.verification?.ok, true);
  assert.equal(pass.answerVerification?.ok, true);
  assert.match(pass.receiptId, /^qr_/);
  assert.ok(pass.citation);
  assert.equal(pass.pack.byteSha256, before);

  const edited = await fetch(new URL('/api/edit-answer', demo.url), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      answer: pass.answer.replace('seven', 'eight'),
    }),
  });
  const editedBody = await edited.json();
  assert.equal(editedBody.answerVerification?.ok, false);
  assert.match(editedBody.answerVerification?.reason ?? '', /digest|match/i);

  await fetch(new URL('/api/reset', demo.url), { method: 'POST' });
  const tampered = await fetch(new URL('/api/tamper-receipt', demo.url), {
    method: 'POST',
  });
  const tamperedBody = await tampered.json();
  assert.equal(tamperedBody.verification?.ok, false);
  assert.ok(tamperedBody.verification?.reason);

  const reset = await fetch(new URL('/api/reset', demo.url), {
    method: 'POST',
  });
  const resetBody = await reset.json();
  assert.equal(resetBody.verification?.ok, true);
  assert.equal(resetBody.answerVerification?.ok, true);

  const denied = await requestWithHost(demo.url, 'example.com');
  assert.equal(denied, 403);

  const after = createHash('sha256')
    .update(readFileSync(packPath))
    .digest('hex');
  assert.equal(after, before);
});
