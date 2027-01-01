import assert from 'node:assert/strict';
import { readFile, readdir, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { openReader, fixture } from './knolo.mjs';
import { createBot } from './bot.mjs';
import { ask, click } from './web.mjs';

const refund = 'What are the refund windows?';
const overview = 'What is a Knolo receipt?';
const receipt = response => response.card.children[0].content.split(' · ')[1];

test('Chat SDK web turns backed by local Knolo stdio', async t => {
  const mount = await fixture();
  const reader = await openReader([mount]);
  const bot = createBot({ reader, getUser: () => ({ id: 'local' }) });
  t.after(async () => {
    await bot.shutdown();
    await reader.close();
  });

  const searches = async () => (await readdir(reader.auditDir))
    .filter(name => /^qr_[a-f0-9]{24}\.json$/.test(name)).sort();
  const source = async file => (await readFile(join(import.meta.dirname, '../glama/docs', file), 'utf8')).replaceAll('\r\n', '\n');

  await t.test('a later request cannot replace a previous card, even with a reused user message ID', async () => {
    const first = await ask(bot, 'support', refund, 'same');
    const second = await ask(bot, 'support', overview, 'same');
    assert.notEqual(first.id, second.id);
    assert.notEqual(receipt(first), receipt(second));
    const before = await searches();
    assert.equal(before.length, 2);
    for (const [message, file] of [[second, 'overview.md'], [first, 'refunds.md'], [second, 'overview.md']]) {
      const result = await click(bot, 'support', message);
      assert.equal(result.status, 200);
      assert.equal(result.card.title, 'Replayed ' + receipt(message));
      assert.equal(result.card.children[0].content, await source(file));
      assert.equal(result.card.children[1].content, mount.id + ' · ' + mount.stateRoot);
      assert.match(result.card.children[2].content, /^sha256-[0-9a-f]{64} · bytes \[0, \d+\)$/);
    }
    assert.deepEqual(await searches(), before);
  });

  await t.test('regeneration can return identical text under a new receipt', async () => {
    const a = await ask(bot, 'regenerated', refund, 'repeat');
    const b = await ask(bot, 'regenerated', refund, 'repeat');
    assert.notEqual(receipt(a), receipt(b));
    const left = await click(bot, 'regenerated', a);
    const right = await click(bot, 'regenerated', b);
    assert.equal(left.card.title, 'Replayed ' + receipt(a));
    assert.equal(right.card.title, 'Replayed ' + receipt(b));
    assert.deepEqual(left.card.children, right.card.children);
  });

  await t.test('parallel conversations keep their own cards', async () => {
    const [a, b] = await Promise.all([
      ask(bot, 'west', refund, 'm1'), ask(bot, 'east', overview, 'm1'),
    ]);
    assert.equal((await click(bot, 'east', a)).status, 403);
    assert.equal((await click(bot, 'west', b)).status, 403);
    assert.equal((await click(bot, 'west', a)).card.children[0].content, await source('refunds.md'));
    assert.equal((await click(bot, 'east', b)).card.children[0].content, await source('overview.md'));
  });

  await t.test('missing receipt stops only that card without a fallback search', async () => {
    const lost = await ask(bot, 'audit', overview);
    const kept = await ask(bot, 'audit', refund);
    const id = receipt(lost);
    assert.match(id, /^qr_[a-f0-9]{24}$/);
    await unlink(join(reader.auditDir, id + '.json'));
    const before = await searches();
    const unavailable = await click(bot, 'audit', lost);
    assert.equal(unavailable.text, 'Cannot replay this card.');
    assert.equal(unavailable.card, undefined);
    assert.equal((await click(bot, 'audit', kept)).card.title, 'Replayed ' + receipt(kept));
    assert.deepEqual(await searches(), before);
  });

  await t.test('unknown questions stay out of the query log', async () => {
    const before = await searches();
    const result = await ask(bot, 'unmapped', 'Something outside the catalog');
    assert.equal(result.text, 'Choose a supported topic.');
    assert.deepEqual(await searches(), before);
  });

  await t.test('empty searches and partial matches do not produce a source', async () => {
    for (const query of ['zzzzzzzz', 'refunds zzzzzzzz']) {
      assert.equal(await reader.lookup({ imageId: mount.id, query }), null);
    }
  });

  await t.test('two valid searches cannot exchange their source locators', async () => {
    const first = await reader.lookup({ imageId: mount.id, query: 'refunds' });
    const second = await reader.lookup({ imageId: mount.id, query: 'integrity check' });
    await assert.rejects(reader.review({ ...first, objectId: second.objectId }));
    await assert.rejects(reader.review({ ...first, receiptId: second.receiptId }));
    assert.equal(await reader.review(first), await source('refunds.md'));
  });
});
