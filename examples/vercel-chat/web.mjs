import { randomUUID } from 'node:crypto';

// Drive the real Web adapter without opening a listening port. Only the
// browser is simulated. Its input and the response use the AI SDK UI protocol.
export async function send(bot, body) {
  const pending = [];
  const request = new Request('https://chat.invalid', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const response = await bot.webhooks.web(request, { waitUntil: task => pending.push(task) });
  const text = await response.text();
  await Promise.all(pending);
  if (!response.ok) return { status: response.status };
  const events = text.split('\n').filter(s => s.startsWith('data: {')).map(s => JSON.parse(s.slice(6)));
  if (events.some(e => e.type === 'error') || events.at(-1)?.type !== 'finish')
    throw new Error('Web stream did not finish cleanly');
  const card = events.find(e => e.type === 'data-card');
  return {
    status: response.status,
    id: card?.id,
    card: card?.data,
    text: events.filter(e => e.type === 'text-delta').map(e => e.delta).join(''),
  };
}

export const ask = (bot, id, text, messageId = randomUUID()) =>
  send(bot, { id, messages: [{ id: messageId, role: 'user', parts: [{ type: 'text', text }] }] });

export const click = (bot, conversationId, card) =>
  send(bot, { conversationId, type: 'action', actionId: 'review', messageId: card.id });
