import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import { KnoloOpenClawService } from '../dist/index.js';

const caller = { agentId: 'mcp' };
const policy = {
  version: 1,
  default: 'deny',
  rules: ['query', 'read'].map((action) => ({
    effect: 'allow',
    action,
    principal: 'mcp:reader',
    kind: 'chunk',
  })),
};
const filler = 'This line is about something else entirely.\n'.repeat(60);

async function mount(t, text, options = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-excerpt-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const image = createKnowledgeImageV5({
    actor: 'excerpt-test',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(text),
        meta: { path: 'guide.md' },
      },
    ],
  });
  const imagePath = path.join(root, 'guide.v5');
  const policyPath = path.join(root, 'policy.json');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  return KnoloOpenClawService.create({
    auditDir: path.join(root, 'audit'),
    ...options,
    mounts: [
      {
        id: 'guide',
        path: imagePath,
        sha256: createHash('sha256').update(image.bytes).digest('hex'),
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['mcp'],
        principal: 'mcp:reader',
      },
    ],
  });
}

async function searchOne(service, query) {
  const found = await service.search({ query }, caller);
  assert.equal(found.hits.length, 1);
  return { hit: found.hits[0], receiptId: found.receipts[0].receiptId };
}

test('an excerpt below the header of a box chunk still names its source', async (t) => {
  const answer = 'Refunds for annual plans take 30 days.\n';
  const header = 'source: guide.md\nlocator: lines 1-80\n\n';
  const service = await mount(t, `${header}${filler}${answer}`);
  const { hit } = await searchOne(service, 'annual refunds');
  assert.ok(hit.start > header.length);
  assert.equal(hit.source, 'guide.md');
});

test('an excerpt starts at the lines that match, not at the top', async (t) => {
  const answer = 'Refunds for annual plans take 30 days.\n';
  const text = `# Billing guide\n\nHow plans work.\n${filler}${answer}${filler}`;
  const service = await mount(t, text);
  const { hit, receiptId } = await searchOne(service, 'annual refunds');
  assert.ok(hit.excerpt.startsWith(answer), hit.excerpt.slice(0, 80));
  assert.equal(
    Buffer.from(text).subarray(hit.start, hit.end).toString(),
    hit.excerpt
  );
  assert.equal(hit.end - hit.start, 1600);
  await service.verifyReceipt(receiptId);

  const read = await service.get(
    {
      imageId: hit.imageId,
      objectId: hit.objectId,
      stateRoot: hit.stateRoot,
      start: hit.start,
      end: hit.end,
    },
    caller
  );
  assert.equal(read.content, hit.excerpt);
});

test('the window with the most different search terms wins', async (t) => {
  const partial = 'Refunds. Refunds. Refunds.\n';
  const full = 'Annual plans: refunds take 30 days.\n';
  const service = await mount(t, filler + partial + filler + full + filler);
  const { hit } = await searchOne(service, 'annual refunds');
  assert.ok(hit.excerpt.startsWith(full), hit.excerpt.slice(0, 80));
});

test('the excerpt stays at the top when the top matches as well', async (t) => {
  const line = 'Annual refunds take 30 days.\n';
  const top = await mount(t, `# Billing\n\n${line}${filler}${line}`);
  assert.equal((await searchOne(top, 'annual refunds')).hit.start, 0);

  const short = await mount(t, `Intro.\n\n${line}`);
  const { hit } = await searchOne(short, 'annual refunds');
  assert.equal(hit.excerpt, `Intro.\n\n${line}`);
});

test('only whole words move the excerpt', async (t) => {
  const service = await mount(
    t,
    `${filler}Prefunds and refundsable.\n${filler}Refunds: 30 days.\n${filler}`
  );
  const { hit } = await searchOne(service, 'refunds');
  assert.ok(hit.excerpt.startsWith('Refunds: 30'), hit.excerpt.slice(0, 80));
});

test('a long line without breaks is entered at a word', async (t) => {
  const words = 'größer überall '.repeat(400);
  const text = `\uFEFF${words}Refunds take 30 days. ${words}`;
  const service = await mount(t, text, { maxExcerptBytes: 600 });
  const { hit, receiptId } = await searchOne(service, 'refunds');
  assert.match(hit.excerpt, /Refunds take 30 days\./);
  assert.match(hit.excerpt, /^(größer|überall|Refunds) /);
  assert.equal(
    Buffer.from(text).subarray(hit.start, hit.end).toString(),
    hit.excerpt
  );
  await service.verifyReceipt(receiptId);
});

test('a quoted phrase moves the excerpt as a phrase', async (t) => {
  const service = await mount(
    t,
    `${filler}Plans that are annual.\n${filler}The annual plans.\n${filler}`
  );
  const { hit } = await searchOne(service, '"annual plans"');
  assert.ok(hit.excerpt.startsWith('The annual plans.'), hit.excerpt);
});
