import { Actions, Button, Card, CardText, Chat } from 'chat';
import { createMemoryState } from '@chat-adapter/state-memory';
import { createWebAdapter } from '@chat-adapter/web';

const key = (thread, messageId) => JSON.stringify(['knolo', thread.id, messageId]);

const catalog = new Map([
  ['What are the refund windows?', 'refunds'],
  ['What is a Knolo receipt?', 'integrity check'],
]);

function topic(text) {
  const query = catalog.get(text);
  return query && { imageId: 'glama-demo', query };
}

// Use an independently authenticated getUser in any deployed host.
// The demo passes a constant user only for in-process Request objects.
export function createBot({ reader, getUser, select = topic }) {
  const userName = 'knolo';
  const state = createMemoryState();
  const bot = new Chat({
    userName,
    adapters: {
      web: createWebAdapter({ userName, getUser, persistMessageHistory: false }),
    },
    state,
    logger: 'silent',
  });
  bot.onDirectMessage(async (thread, message) => {
    const request = select(message.text, thread.id);
    if (!request) return thread.post('Choose a supported topic.');
    let ref;
    try {
      ref = await reader.lookup(request);
    } catch {
      return thread.post('Lookup unavailable.');
    }
    if (!ref) return thread.post('No single matching source.');
    const sent = await thread.post(Card({
      title: 'Source for ' + ref.query,
      children: [
        CardText(ref.imageId + ' · ' + ref.receiptId),
        Actions([Button({ id: 'review', label: 'Replay and show source' })]),
      ],
    }));
    // The SDK issues a fresh card ID on regeneration, even if the browser
    // reuses its user message ID. Retain locators only, never prior excerpts.
    await state.set(key(thread, sent.id), ref, 10 * 60 * 1000);
  });

  bot.onAction('review', async ({ thread, messageId }) => {
    if (!thread) return;
    const ref = await state.get(key(thread, messageId));
    if (!ref) return thread.post('Card expired. Ask again.');
    let source;
    try {
      source = await reader.review(ref);
    } catch {
      return thread.post('Cannot replay this card.');
    }
    await thread.post(Card({
      title: 'Replayed ' + ref.receiptId,
      children: [
        CardText(source),
        CardText(ref.imageId + ' · ' + ref.stateRoot),
        CardText(ref.objectId + ' · bytes [' + ref.start + ', ' + ref.end + ')'),
      ],
    }));
  });
  return bot;
}
