// ElizaOS plugin for Knolo.
//
// The host owns the model. This plugin only mounts a pinned local Knowledge
// Image, answers a query, and returns the roots a receipt can be checked
// against. It does not contact a server and does not read an API key.
//
// KNOLO_IMAGE_PATH must point at a V5 Knowledge Image built with @knolo/box
// or `knolo build`.
import { readFile } from 'node:fs/promises';
import { mountKnowledgeImageV5, queryKnowledgeImageV5 } from '@knolo/core';

function requireImagePath() {
  const value = process.env.KNOLO_IMAGE_PATH;
  if (!value) throw new Error('KNOLO_IMAGE_PATH is not set.');
  return value;
}

async function searchImage(query) {
  const bytes = await readFile(requireImagePath());
  const image = mountKnowledgeImageV5(bytes);
  // The query API takes EQL v1; escape the text into a SEARCH clause.
  const escaped = query.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const result = queryKnowledgeImageV5(image, `FROM * SEARCH "${escaped}"`);
  return {
    query,
    stateRoot: image.stateRoot,
    planRoot: result.planRoot,
    resultRoot: result.resultRoot,
    hits: result.hits.map((hit) => ({
      objectId: hit.objectId,
      kind: hit.kind,
    })),
  };
}

export const knoloSearchAction = {
  name: 'KNOLO_SEARCH',
  similes: ['SEARCH_KNOWLEDGE', 'KNOLO_QUERY'],
  description:
    'Search a locally mounted Knolo Knowledge Image and return a verifiable receipt.',
  validate: async () => true,
  handler: async (_runtime, message, _state, _options, callback) => {
    const query =
      typeof message?.content?.text === 'string'
        ? message.content.text.trim()
        : '';
    if (!query) {
      const text = 'KNOLO_SEARCH needs a query.';
      await callback?.({ text, action: 'KNOLO_SEARCH' });
      return { success: false, text };
    }
    const summary = await searchImage(query);
    const text = JSON.stringify(summary, null, 2);
    await callback?.({ text, action: 'KNOLO_SEARCH' });
    return { success: true, text, data: summary };
  },
  examples: [],
};

export const knoloPlugin = {
  name: 'knolo',
  description:
    'Mount a pinned Knolo Knowledge Image and answer queries with a verified receipt.',
  actions: [knoloSearchAction],
  providers: [],
  evaluators: [],
  services: [],
};

export default knoloPlugin;