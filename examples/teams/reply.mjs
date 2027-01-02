import { openKnoloMcp } from '@knolo/mcp';
import { MessageActivityInput } from '@microsoft/teams.api';

// Teams limits document names to 80 characters and abstracts to 160.
function preview(text, limit) {
  if (text.length <= limit) return text;
  return text.slice(0, limit - 1).replace(/[\uD800-\uDBFF]$/, '') + '…';
}

export async function openTeamsSearch(configPath) {
  const { config, service } = await openKnoloMcp(configPath);
  const caller = { agentId: config.agentId };
  if (config.sessionId) caller.sessionId = config.sessionId;
  const limit = Math.min(config.maxHits, 3);

  return async function reply(query) {
    const { hits } = await service.search({ query, limit }, caller);
    if (!hits.length) return new MessageActivityInput('No matching passages.');

    const message = new MessageActivityInput().withTextFormat('plain');
    // The service applies limit per image. Bound the whole Teams message too.
    for (const [index, hit] of hits.slice(0, limit).entries()) {
      const position = index + 1;
      const excerpt = preview(hit.excerpt, 160);
      const partial = hit.match === 'partial' ? 'Partial match: ' : '';
      message.addText(
        `${index ? '\n\n' : ''}${partial}${excerpt} [${position}]`
      );
      message.addCitation(position, {
        name: preview(hit.imageId, 80),
        abstract: excerpt,
        icon: 'Text',
        text: JSON.stringify({
          type: 'AdaptiveCard',
          version: '1.3',
          body: [
            {
              type: 'FactSet',
              facts: [
                { title: 'Receipt', value: hit.receiptId },
                { title: 'State root', value: hit.stateRoot },
                { title: 'Object', value: hit.objectId },
                { title: 'Source bytes', value: `${hit.start}–${hit.end}` },
              ],
            },
          ],
        }),
      });
    }
    return message;
  };
}
