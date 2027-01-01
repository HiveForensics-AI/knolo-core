import assert from 'node:assert/strict';
import { openReader, fixture } from './knolo.mjs';
import { createBot } from './bot.mjs';
import { ask, click } from './web.mjs';

const reader = await openReader([await fixture()]);
const bot = createBot({ reader, getUser: () => ({ id: 'offline' }) });
try {
  const first = await ask(bot, 'support', 'What are the refund windows?');
  const second = await ask(bot, 'support', 'What is a Knolo receipt?');
  console.log('First card:', first.card.children[0].content);
  console.log('Second card:', second.card.children[0].content);

  // Open the older card after the newer one has already been answered.
  for (const [result, expected] of [[second, 'integrity check'], [first, '30 days']]) {
    const { card } = await click(bot, 'support', result);
    const id = result.card.children[0].content.split(' · ')[1];
    assert.equal(card.title, 'Replayed ' + id);
    assert.ok(card.children[0].content.includes(expected));
    console.log('\n' + card.title);
    for (const item of card.children) console.log(item.content.trim());
  }
} finally {
  await bot.shutdown();
  await reader.close();
}
