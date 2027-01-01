# Vercel Chat SDK

[Run the offline example](../../examples/vercel-chat/README.md) to let a
chat user revisit a Knolo source after other turns have completed. This
integration uses the Chat SDK Web adapter’s interactive cards. It runs
without a model. For model-facing tools see [AI SDK](ai-sdk.md).

## What each side owns

| Step | Host | Knolo |
| --- | --- | --- |
| Question | Map a supported topic to an image ID and a fixed query. | Search just that mount and write a local receipt. |
| Card | Associate the outgoing card ID and thread with the result locator. | Verify the receipt and its only returned span. |
| Click | Use the Web adapter’s action event to recover the original locator. | Replay the receipt again and read the same object and byte range at the pinned root. |

The card ID comes from `thread.post`. The Web adapter assigns the thread
from the resolved user and conversation. A message regeneration can reuse a
client ID, so keep a separate entry for every outgoing card. Even two
searches that return identical text can have distinct receipts. Ignore
client-supplied chat history when deciding which evidence to show.

## Adapt to your host

1. Call `openReader` with your approved [MCP mounts](../../packages/mcp/README.md).
   The demo uses agent ID `chat` and the existing Glama reader policy. Keep
   the paths, digests and choice of mount under host control.
2. Construct `createBot({ reader, getUser, select })` once. Supply your own
   authenticated `getUser(request)`. The constant identity in the demo only
   suits the in-process client. Map `select(text, threadId)` to a trusted
   `{ imageId, query }` or return nothing for unsupported questions. Only one
   full match among the returned hits qualifies for this example.
3. Route your web requests through `bot.webhooks.web` and consume the
   [Web adapter’s card actions](https://chat-sdk.dev/adapters/official/web#cards-and-interactive-actions).
   A card has one button. The user sends its action ID and card ID, never a
   filesystem path, receipt file or query to replay.
4. Shut down the bot and close the reader when the host stops. The example
   stores references in memory for ten minutes. Restarting the process loses
   those references. The temporary audit directory is local and contains
   queries. Closing the reader removes it. Use separate retention and access
   policies for any persistent deployment.

If the reference has expired, the receipt cannot be replayed, or the source
no longer matches its pin, the user gets no excerpt. A retry requires an
explicit new question. The receipt establishes retrieval integrity without
settling the underlying business question.
