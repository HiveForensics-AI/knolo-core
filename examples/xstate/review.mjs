import { assign, createMachine, fromPromise } from 'xstate';

// Use one actor per conversation. The host chooses both caller and mount.
export function citationReview(service, caller, imageId) {
  const empty = { query: null, preview: null, citation: null };
  const search = fromPromise(async ({ input, signal }) => {
    const result = await service.search(
      { query: input, imageIds: [imageId], limit: 1 },
      caller,
      // XState discards late results. Also stop a queued Knolo audit write.
      () => signal.throwIfAborted()
    );
    const hit = result.hits[0];
    return hit?.match === 'all' ? Object.freeze(hit) : null;
  });

  const replay = fromPromise(async ({ input: hit, signal }) => {
    await service.verifyReceipt(hit.receiptId);
    signal.throwIfAborted();
    const { objectId, stateRoot, start, end } = hit;
    const { content } = await service.get(
      { imageId, objectId, stateRoot, start, end },
      caller
    );
    if (content !== hit.excerpt) throw new Error('Reviewed text changed');
    return hit;
  });

  return createMachine({
    initial: 'idle',
    context: empty,
    on: {
      ASK: {
        target: '.searching',
        reenter: true,
        actions: assign(({ event }) => ({ ...empty, query: event.query })),
      },
      CLEAR: { target: '.idle', actions: assign(empty) },
    },
    states: {
      idle: {},
      searching: {
        invoke: {
          src: search,
          input: ({ context }) => context.query,
          onDone: [
            {
              guard: ({ event }) => event.output !== null,
              target: 'review',
              actions: assign({ preview: ({ event }) => event.output }),
            },
            { target: 'abstained' },
          ],
          onError: 'failed',
        },
      },
      review: {
        on: {
          APPROVE: {
            guard: ({ context, event }) =>
              event.receiptId === context.preview.receiptId,
            target: 'replaying',
          },
        },
      },
      replaying: {
        invoke: {
          src: replay,
          input: ({ context }) => context.preview,
          onDone: {
            target: 'cited',
            actions: assign({
              preview: null,
              citation: ({ event }) => event.output,
            }),
          },
          onError: 'failed',
        },
      },
      cited: {},
      abstained: {},
      failed: { entry: assign(empty) },
    },
  });
}
