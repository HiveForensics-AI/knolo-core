import { toolDefinition, type ChatMiddleware } from '@tanstack/ai';
import type { createKnoloMcp } from '@knolo/mcp';
import { z } from 'zod';

const location = z.object({
  ref: z.number().int().positive(),
  objectId: z.string(),
  start: z.number().int().nonnegative(),
  end: z.number().int().nonnegative(),
});

export const metadataSchema = z.object({
  knolo: z.object({
    imageId: z.string(),
    stateRoot: z.string(),
    receiptId: z.string().startsWith('qr_'),
    sources: z.array(location),
  }),
});

export const searchDefinition = toolDefinition({
  name: 'knolo_search',
  description:
    'Search the pinned guide. Cite passages by ref within this call. Partial matches may omit terms. If there are no passages, say the guide has no match.',
  inputSchema: z.strictObject({ query: z.string().trim().min(1).max(256) }),
  outputSchema: z.object({
    match: z.enum(['all', 'any', 'partial', 'none']),
    passages: z.array(
      z.object({ ref: z.number().int().positive(), text: z.string() })
    ),
  }),
  resultMetadataSchema: metadataSchema,
});

// Preserve the UI stream and history. Custom adapters see providerMessages.
export const keepReceiptsLocal = {
  name: 'knolo-receipts-in-ui',
  onConfig(_ctx, { messages, providerMessages }) {
    return {
      providerMessages: (providerMessages ?? messages).map((message) => {
        if (message.role !== 'tool' || !message.metadata?.knolo) return message;
        const { metadata, ...rest } = message;
        const { knolo: _receipt, ...other } = metadata;
        return Object.keys(other).length ? { ...rest, metadata: other } : rest;
      }),
    };
  },
} satisfies ChatMiddleware;

type Knolo = Awaited<ReturnType<typeof createKnoloMcp>>;
type Host = {
  config: Pick<Knolo['config'], 'agentId' | 'sessionId' | 'maxHits'>;
  service: Pick<Knolo['service'], 'search' | 'verifyReceipt'>;
};

// Bind the mount and caller on the server. No identity or path in the tool input.
export function bindKnoloSearch({ config, service }: Host, imageId: string) {
  const { agentId, sessionId, maxHits } = config;
  const caller = { agentId, ...(sessionId === undefined ? {} : { sessionId }) };
  const limit = Math.min(4, maxHits);

  return searchDefinition.server(async ({ query }, context) => {
    if (!context?.setResultMetadata) {
      throw new Error('Missing TanStack AI tool context.');
    }
    try {
      const { hits, receipts } = await service.search(
        { query, imageIds: [imageId], limit },
        caller
      );
      const [receipt] = receipts;
      if (receipts.length !== 1 || receipt?.imageId !== imageId) {
        throw new Error('Expected one receipt for the selected image.');
      }
      const { receiptId, stateRoot, match } = receipt;
      await service.verifyReceipt(receiptId);

      context.setResultMetadata({
        knolo: {
          imageId,
          stateRoot,
          receiptId,
          sources: hits.map(({ objectId, start, end }, i) => ({
            ref: i + 1,
            objectId,
            start,
            end,
          })),
        },
      });
      return {
        match,
        passages: hits.map(({ excerpt }, i) => ({ ref: i + 1, text: excerpt })),
      };
    } catch {
      // The host can log diagnostics privately. Never echo local paths in chat.
      throw new Error('Knolo could not return verified search results.');
    }
  });
}
