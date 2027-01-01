# Reopen a Knolo source in Vercel Chat SDK

A customer asks about refunds, then asks what a receipt means. They click
the **first** card. Looking up the thread’s latest receipt would show the
Knolo overview. Even the user message ID can repeat when a client regenerates
a turn.

This example gives each **outgoing** card a reference to its own local
Knolo search. Clicking **Replay and show source** replays that receipt and
reads the original byte range over stdio. An old card never triggers a fresh
search. Losing its receipt leaves that card unavailable.

## Run

Use Node.js 22.13 or later. From the Knolo repository root, install the
example’s locked dependencies and run the demo and tests.

```sh
npm ci --prefix examples/vercel-chat --ignore-scripts --no-audit --no-fund
node examples/vercel-chat/demo.mjs
node --test examples/vercel-chat/smoke.test.mjs
```

The two card lines have different receipt IDs. The second card opens the
Knolo overview. The first still opens the refund policy with both 30-day
and 14-day windows. Each source includes its image ID, state root, object ID
and half-open byte range. Receipt IDs change between runs.

The [Chat SDK Web adapter](https://chat-sdk.dev/adapters/official/web)
processes real message and button events. An [in-process client](web.mjs)
supplies synthetic browser requests and consumes the AI SDK UI event stream.
The [reader](knolo.mjs) starts the published `@knolo/mcp@0.2.7` over stdio
and uses `@knolo/tools@0.2.5` to replay receipts. It reuses the
[Glama demo](../glama/README.md) image, pins and policy in this repository.
After installation there is no network, model call, API key, browser,
listener or workspace build required.

## Reuse

[The integration guide](../../docs/integrations/vercel-chat.md) covers
routing, expiry and the boundary between a card and its evidence. The
example recognises two exact questions in [the bot](bot.mjs). Unknown
questions stay out of Knolo’s audit log. Both the in-memory state and the
temporary audit directory are discarded at shutdown.

The tests cover repeated message IDs, revisiting old results, concurrent
threads, lost receipts, incomplete matches and mismatched locators. A
receipt verifies retrieval. It cannot establish whether a refund is due.

## License and authorship

Apache-2.0. OpenAI Codex generated and tested this example and wrote its
documentation for GUIJI2004 (Knolo challenge #294, Lane 2).
