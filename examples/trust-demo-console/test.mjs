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

  assert.match(
    html,
    /<textarea id="question">How long do we keep closed matter files\?<\/textarea>/
  );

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
    body: JSON.stringify({ changeWord: true }),
  });
  const editedBody = await edited.json();
  assert.notEqual(editedBody.answer, pass.answer);
  assert.equal(editedBody.answerVerification?.ok, false);
  assert.match(editedBody.answerVerification?.reason ?? '', /digest|match/i);

  await fetch(new URL('/api/reset', demo.url), { method: 'POST' });
  const secondQuestion = await fetch(new URL('/api/ask', demo.url), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      question: 'Who runs a conflict check before opening a matter?',
    }),
  });
  const secondPass = await secondQuestion.json();
  assert.match(secondPass.answer, /conflicts analyst/u);
  const secondEdit = await fetch(new URL('/api/edit-answer', demo.url), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ changeWord: true }),
  });
  const secondEditBody = await secondEdit.json();
  assert.notEqual(secondEditBody.answer, secondPass.answer);
  assert.equal(secondEditBody.answerVerification?.ok, false);
  const secondReset = await fetch(new URL('/api/reset', demo.url), {
    method: 'POST',
  });
  assert.equal((await secondReset.json()).answerVerification?.ok, true);

  const manual = await demo.editAnswer('A conflicts manager runs the check.');
  assert.equal(manual.answer, 'A conflicts manager runs the check.');
  assert.equal(manual.answerVerification?.ok, false);
  await demo.reset();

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

test('custom packs stay extractive and no-answer states stay disabled', async (t) => {
  const clinicPack = path.resolve(
    here,
    '../clinic-starter-pack/verification/skills.v5'
  );
  const demo = await startTrustDemo({ pack: clinicPack, port: 0 });
  t.after(() => demo.close());

  const page = await fetch(demo.url);
  const html = await page.text();
  assert.match(html, /No prepared questions for this pack/u);
  assert.doesNotMatch(html, /closed matter files/u);
  const state = await (await fetch(new URL('/api/state', demo.url))).json();
  assert.deepEqual(state.lockHistory.packs, {});
  const custom = await demo.ask('How long do we keep closed matter files?');
  assert.equal(custom.mode, 'extractive');
  assert.doesNotMatch(custom.answer, /seven years/u);
  assert.ok(custom.answer);
  assert.ok(custom.citation.includes(custom.answer));
  assert.match(custom.citation, /source: skills\//u);
  assert.doesNotMatch(custom.answer, /^(source|locator): /mu);
  assert.equal(custom.answerVerification?.ok, true);

  const abstain = await demo.ask(
    'xylophonequasar nebulaflux treaty withholding'
  );
  assert.equal(abstain.mode, 'abstain');
  assert.equal(abstain.answer, '');
  assert.equal(abstain.citation, '');
  assert.equal(abstain.canEdit, false);
  assert.equal(abstain.answerVerification, null);
  await assert.rejects(demo.changeAnswerWord(), /No answer is available/u);
  const reset = await demo.reset();
  assert.equal(reset.mode, 'abstain');
  assert.equal(reset.verification?.ok, true);
});
