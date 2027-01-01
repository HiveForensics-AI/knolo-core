import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { createKnowledgeImageV5 } from '@knolo/core';
import { KnoloOpenClawService } from '@knolo/tools';
import {
  annual,
  annualLine,
  monthlyLine,
  openDemo,
  caller,
  scripted,
} from './demo.mjs';
import { makeLookup } from './lookup.mjs';

const pick = (n, text) => 'Label: L' + n + '\nQuote: ' + text;
const mount = (service) => makeLookup({ service, caller, imageId: 'support' });
// A journal may share the audit directory. Count query receipts only and
// target the exact file when testing loss of the record during generation.
async function onlyQueryFile(dir) {
  const files = (await readdir(dir)).filter((name) =>
    /^qr_[0-9a-f]{24}\.json$/.test(name)
  );
  assert.equal(files.length, 1);
  return files[0];
}

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'knolo-ax-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const service = await openDemo(dir);
  const record = async (id) =>
    JSON.parse(await readFile(join(dir, id + '.json'), 'utf8'));
  return { dir, service, record, lookup: mount(service) };
}

test('Ax corrects a genuine quotation for the wrong plan without a second search', async (t) => {
  const { lookup, dir, record, service } = await fixture(t);
  const prompts = [];
  const ai = scripted((req) => {
    prompts.push(JSON.stringify(req.chatPrompt));
    return prompts.length === 1 ? pick(2, monthlyLine) : pick(1, annualLine);
  });
  const result = await lookup(ai, annual);
  assert.equal(prompts.length, 2);
  assert.match(prompts[0], /14 days/);
  assert.match(prompts[1], /matching label/);
  assert.doesNotMatch(
    prompts.join(''),
    /qr_[0-9a-f]{24}|sha256-|ax-example|mcp:reader/
  );
  assert.equal(result.status, 'quoted');
  assert.equal(result.quote, annualLine);
  const { receiptId, ...span } = result.evidence;
  const receipt = await record(receiptId);
  assert.equal(receipt.query, annual.query);
  assert.equal(receipt.caller.agentId, caller.agentId);
  assert.equal(receipt.stateRoot, span.stateRoot);
  assert.ok(
    receipt.returned.some(
      (r) =>
        r.objectId === span.objectId &&
        r.start <= span.start &&
        span.end <= r.end
    )
  );
  assert.equal((await service.get(span, caller)).content, result.quote);
  assert.equal(await onlyQueryFile(dir), receiptId + '.json');
});

test('a second process can export and replay the selected passage with the stock CLI', async (t) => {
  const { lookup, dir } = await fixture(t);
  const result = await lookup(
    scripted(() => pick(1, annualLine)),
    annual
  );
  const { receiptId, objectId, stateRoot, start, end } = result.evidence;
  const cli = fileURLToPath(
    new URL('../../packages/cli/bin/knolo.mjs', import.meta.url)
  );
  const glama = fileURLToPath(new URL('../glama/', import.meta.url));
  const run = (...args) =>
    JSON.parse(
      execFileSync(process.execPath, [cli, 'receipt', ...args], {
        cwd: dir,
        encoding: 'utf8',
        timeout: 15000,
        env: { ...process.env, HOME: dir, USERPROFILE: dir },
      })
    );
  run(
    'export',
    receiptId,
    '--audit-dir',
    dir,
    '--policy',
    join(glama, 'policy.json'),
    '--redact',
    '--out',
    'answer.json'
  );
  const info = run('verify', 'answer.json', '--pack', join(glama, 'demo.v5'));
  assert.equal(info.ok, true);
  assert.equal(info.receiptId, receiptId);
  assert.equal(info.stateRoot, stateRoot);
  assert.equal(info.decision, 'allow');
  assert.equal(info.integrity, 'record-and-replay');
  assert.equal(info.redactedCaller, true);
  const { receipt } = JSON.parse(
    await readFile(join(dir, 'answer.json'), 'utf8')
  );
  assert.equal(receipt.query, annual.query);
  assert.ok(
    receipt.returned.some(
      (r) => r.objectId === objectId && r.start <= start && end <= r.end
    )
  );
  const object = await readFile(join(glama, 'docs', 'refunds.md'));
  assert.equal(object.toString('utf8', start, end), result.quote);
});

test('a partial match, explicit OR or miss never reaches the model', async (t) => {
  const { lookup, record } = await fixture(t);
  let calls = 0;
  const ai = scripted(() => {
    calls++;
    return pick(1, annualLine);
  });
  for (const [query, match] of [
    ['refunds plutonium', 'partial'],
    ['refunds OR monthly', 'any'],
    ['plutonium', 'none'],
  ]) {
    const result = await lookup(ai, { ...annual, query });
    assert.equal(result.reason, 'no-full-match');
    assert.equal((await record(result.receiptId)).match, match);
  }
  assert.equal(calls, 0);
});

test('a hit from another valid receipt is rejected before Ax sees it', async (t) => {
  const { service } = await fixture(t);
  const previous = await service.search({ query: 'monthly' }, caller);
  const search = service.search.bind(service);
  t.mock.method(service, 'search', async (...args) => {
    const current = await search(...args);
    return { ...current, hits: previous.hits };
  });
  let calls = 0;
  const ai = scripted(() => {
    calls++;
    return pick(1, annualLine);
  });
  await assert.rejects(mount(service)(ai, annual), /does not belong/);
  assert.equal(calls, 0);
});

test('the model can explicitly decline a complete match', async (t) => {
  const { lookup } = await fixture(t);
  const result = await lookup(
    scripted(() => 'Label: NONE\nQuote: NONE'),
    annual
  );
  assert.equal(result.reason, 'no-answer');
  assert.ok(!('quote' in result));
});

test('invented quotes, wrong labels and spliced lines exhaust Ax retries', async (t) => {
  const { lookup } = await fixture(t);
  for (const invalid of [
    pick(1, annualLine.replace('30', '90')),
    pick(2, annualLine),
    pick(1, annualLine + ' ' + monthlyLine),
  ]) {
    let calls = 0;
    await assert.rejects(
      lookup(
        scripted(() => {
          calls++;
          return invalid;
        }),
        annual
      )
    );
    assert.ok(
      calls >= 2 && calls <= 3,
      'bounded correction attempts: ' + calls
    );
  }
});

test('parallel calls can reuse L1 without exchanging receipts or evidence', async (t) => {
  const { lookup, record } = await fixture(t);
  const overview = 'Knolo packs knowledge into a pinned local Knowledge Image.';
  const [a, b] = await Promise.all([
    lookup(
      scripted(() => pick(1, annualLine)),
      annual
    ),
    lookup(
      scripted(() => pick(1, overview)),
      { question: 'Where is knowledge packed?', query: 'pinned local' }
    ),
  ]);
  assert.notEqual(a.evidence.receiptId, b.evidence.receiptId);
  assert.notEqual(a.evidence.objectId, b.evidence.objectId);
  assert.equal((await record(a.evidence.receiptId)).query, annual.query);
  assert.equal((await record(b.evidence.receiptId)).query, 'pinned local');
});

test('losing the audit record during generation prevents release', async (t) => {
  const { lookup, dir } = await fixture(t);
  const ai = scripted(async () => {
    const file = await onlyQueryFile(dir);
    await writeFile(join(dir, file), '{}');
    return pick(1, annualLine);
  });
  await assert.rejects(lookup(ai, annual), /receipt envelope/i);
});

test('a caller outside the mount cannot reach Ax', async (t) => {
  const { service } = await fixture(t);
  let calls = 0;
  const lookup = makeLookup({
    service,
    caller: { agentId: 'other' },
    imageId: 'support',
  });
  await assert.rejects(
    lookup(
      scripted(() => {
        calls++;
        return pick(1, annualLine);
      }),
      annual
    ),
    { code: 'ACCESS_DENIED' }
  );
  assert.equal(calls, 0);
});

test('byte spans survive multibyte headings and CRLF, and omit a clipped tail', async (t) => {
  const { dir } = await fixture(t);
  const policyPath = join(dir, 'policy.json');
  const policy = JSON.parse(
    await readFile(new URL('../glama/policy.json', import.meta.url), 'utf8')
  );
  await writeFile(policyPath, JSON.stringify(policy));
  const heading = '# Zürich 🎟\r\n';
  const line = 'Refunds cost €5.';
  const text = heading + line + '\r\nRefunds cost €8 for another plan.\r\n';
  const image = createKnowledgeImageV5({
    policy,
    objects: [
      {
        kind: 'chunk',
        meta: { source: 'refunds.md' },
        bytes: Buffer.from(text),
      },
    ],
  });
  const path = join(dir, 'policy.v5');
  await writeFile(path, image.bytes);
  const service = await KnoloOpenClawService.create({
    auditDir: join(dir, 'audit'),
    maxExcerptBytes: Buffer.byteLength(heading + line + '\r\nRefunds cost €8'),
    mounts: [
      {
        id: 'support',
        path,
        policyPath,
        principal: 'mcp:reader',
        agents: [caller.agentId],
        sha256: createHash('sha256').update(image.bytes).digest('hex'),
        stateRoot: image.stateRoot,
      },
    ],
  });
  const ai = scripted((req) => {
    assert.doesNotMatch(JSON.stringify(req.chatPrompt), /€8/);
    return pick(1, line);
  });
  const answer = await mount(service)(ai, {
    question: 'What is the fee?',
    query: 'refunds',
  });
  const { receiptId, ...span } = answer.evidence;
  assert.equal(span.start, Buffer.byteLength(heading));
  assert.equal(span.end, Buffer.byteLength(heading + line));
  assert.equal((await service.get(span, caller)).content, line);
});
