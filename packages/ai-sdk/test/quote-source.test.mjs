import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import * as core from '@knolo/core';
import { runReceiptCli } from '@knolo/cli/bin/receipt.mjs';
import {
  createUIMessageStream,
  createUIMessageStreamResponse,
  DefaultChatTransport,
  readUIMessageStream,
} from 'ai';
import {
  knoloQuoteSource,
  replayKnoloQuote,
} from '../../../examples/ai-sdk/quote-source.mjs';

const prefix = 'Atelier Étoile 🎨. ';
const quote = 'Workshop refunds close after 30 days.';
const regular = `${prefix}${quote} Back office only.`;
const rush = 'Rush workshop refunds close after 7 days. Rush desk only.';

async function fixture(t, { read = true, maxAuditRecords = 10 } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'knolo-quote-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const principal = 'desk:reader';
  const policy = {
    version: 1,
    default: 'deny',
    rules: (read ? ['read', 'query'] : ['query']).map((action) => ({
      effect: 'allow',
      action,
      principal,
      kind: 'chunk',
    })),
  };
  const image = core.createKnowledgeImageV5({
    policy,
    objects: [regular, rush].map((text) => ({
      kind: 'chunk',
      bytes: new TextEncoder().encode(text),
      meta: { namespace: 'studio' },
    })),
  });
  const imageId = 'internal-desk';
  const pack = join(root, 'policy.v5');
  const policyPath = join(root, 'policy.json');
  const auditDir = join(root, 'audit');
  const configPath = join(root, 'config.json');
  const mount = {
    id: imageId,
    path: pack,
    sha256: createHash('sha256').update(image.bytes).digest('hex'),
    stateRoot: image.stateRoot,
    policyPath,
    principal,
    agents: ['back-office'],
  };
  const config = {
    agentId: 'back-office',
    auditDir,
    maxAuditRecords,
    mounts: [mount],
  };
  await writeFile(pack, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  await writeFile(configPath, JSON.stringify(config));
  const saved = new Map();
  const options = {
    configPath,
    imageId,
    query: 'WORKSHOP REFUNDS',
    choose: (rows) => ({
      id: rows.find((row) => row.excerpt === regular).id,
      quote,
    }),
    archive: (key, bytes) => saved.set(key, bytes),
  };
  return { options, root, pack, auditDir, saved };
}

test('only the chosen quote crosses the AI SDK event stream and its citation replays in the CLI', async (t) => {
  const { options, root, pack, saved } = await fixture(t);
  const response = createUIMessageStreamResponse({
    stream: createUIMessageStream({
      async execute({ writer }) {
        const source = await knoloQuoteSource(options);
        writer.write({ type: 'start' });
        writer.write(source);
        writer.write({ type: 'finish' });
      },
    }),
  });
  // Use the same event parser as useChat, with an in-memory Response.
  const wire = response.clone().text();
  const client = new DefaultChatTransport({ fetch: async () => response });
  const stream = await client.sendMessages({
    trigger: 'submit-message',
    chatId: 'fixture',
    messages: [],
  });
  let message;
  for await (const item of readUIMessageStream({
    stream,
    terminateOnError: true,
  })) {
    message = item;
  }
  assert.equal(message.parts.length, 1);
  const [source] = message.parts;
  assert.equal(source.type, 'source-document');
  const data = source.providerMetadata.knolo;
  assert.equal(data.quote, quote);
  assert.equal(data.start, Buffer.byteLength(prefix));
  assert.equal(data.end, Buffer.byteLength(prefix + quote));
  const body = await wire;
  for (const internal of [
    'WORKSHOP REFUNDS',
    'Back office only',
    'Rush desk only',
    'internal-desk',
    'desk:reader',
    'back-office',
    'qr_',
    'policy.v5',
  ]) {
    assert.ok(!body.includes(internal), internal);
  }
  const raw = saved.get(data.citation.bundleSha256);
  const { receipt } = JSON.parse(raw);
  assert.equal(receipt.returned.length, 2);
  assert.ok(receipt.returned.some((row) => row.objectId === data.objectId));
  const file = join(root, 'export.json');
  const cli = (...args) =>
    runReceiptCli(args, { core, homeDir: root, print() {} });
  await cli(
    'export',
    receipt.receiptId,
    '--config',
    options.configPath,
    '--out',
    file
  );
  assert.deepEqual(await readFile(file), raw);
  const report = await cli('verify', file, '--pack', pack);
  assert.equal(report.integrity, 'record-and-replay');
  assert.deepEqual(await cli('cite', file, '--pack', pack), data.citation);
  assert.equal(await replayKnoloQuote({ ...options, source, raw }), quote);
});

test('restoring a chat checks the saved text, byte range and exact bundle bytes', async (t) => {
  const { options, saved } = await fixture(t);
  const source = await knoloQuoteSource(options);
  const data = source.providerMetadata.knolo;
  const raw = saved.get(data.citation.bundleSha256);
  const restore = (value) =>
    replayKnoloQuote({ ...options, source, raw: value });
  // Extra whitespace preserves a valid receipt but changes the saved citation.
  const reformatted = Buffer.concat([raw, Buffer.from('\n')]);
  await assert.rejects(restore(reformatted), /Saved citation differs/);
  data.quote = quote.replace('30', '60');
  await assert.rejects(restore(raw), /Source bytes differ/);
  data.quote = quote;
  data.end += 100;
  await assert.rejects(restore(raw), /does not cover/);
});

test('rejects stale choices, misattributed quotes and ambiguous substrings', async (t) => {
  const { options, saved } = await fixture(t);
  let old;
  const capture = (rows) => {
    old = options.choose(rows);
    return null;
  };
  assert.equal(await knoloQuoteSource({ ...options, choose: capture }), null);
  for (const [choose, expected] of [
    [() => old, /current candidate/],
    [(rows) => ({ ...options.choose(rows), quote: '7 days' }), /exactly once/],
    [(rows) => ({ ...options.choose(rows), quote: 'e' }), /exactly once/],
    [(rows) => ({ ...options.choose(rows), quote: '45 days' }), /exactly once/],
  ]) {
    await assert.rejects(knoloQuoteSource({ ...options, choose }), expected);
  }
  assert.equal(saved.size, 0);
});

test('no hit, a fallback match and explicit OR abstain before selection', async (t) => {
  const { options, saved } = await fixture(t);
  for (const query of ['ceramics', 'workshop ceramics', 'workshop OR rush']) {
    const source = await knoloQuoteSource({
      ...options,
      query,
      choose: assert.fail,
    });
    assert.equal(source, null);
  }
  assert.equal(saved.size, 0);
});

test('search permission alone does not allow a quote', async (t) => {
  const { options, saved } = await fixture(t, { read: false });
  await assert.rejects(knoloQuoteSource(options), /ACCESS_DENIED/);
  assert.equal(saved.size, 0);
});

test('a changed pack or failed archive prevents emission', async (t) => {
  const { options, pack, saved } = await fixture(t);
  const archive = () => {
    throw new Error('archive full');
  };
  await assert.rejects(
    knoloQuoteSource({ ...options, archive }),
    /archive full/
  );
  const choose = async (rows) => {
    await writeFile(pack, 'replacement');
    return options.choose(rows);
  };
  await assert.rejects(
    knoloQuoteSource({ ...options, choose }),
    /digest mismatch/
  );
  assert.equal(saved.size, 0);
});

test('a later search can evict the audit file while the first choice is pending', async (t) => {
  const { options, auditDir, pack, saved } = await fixture(t, {
    maxAuditRecords: 1,
  });
  const choose = async (rows) => {
    await knoloQuoteSource({ ...options, query: 'rush', choose: () => null });
    return options.choose(rows);
  };
  const source = await knoloQuoteSource({ ...options, choose });
  const { citation } = source.providerMetadata.knolo;
  const raw = saved.get(citation.bundleSha256);
  const bundle = JSON.parse(raw);
  assert.equal(bundle.receipt.query, options.query);
  const files = await readdir(auditDir);
  assert.equal(files.length, 1);
  assert.notEqual(files[0], `${bundle.receipt.receiptId}.json`);
  const report = core.verifyKnoloReceiptBundleV1(bundle, await readFile(pack));
  assert.equal(report.ok, true);
  assert.equal(await replayKnoloQuote({ ...options, source, raw }), quote);
});
