# Magentic

The [Magentic example](../../examples/magentic/README.md) gives a Python
chat one function, `lookup(query)`. The host selects the image and pins a
revision before the turn starts. The model can supply only the query.

## Connect a chat

Build the local server and install the pinned dependencies following the
[smoke instructions](../../examples/magentic/README.md#run-the-smoke).
Use this pattern from the example directory with a trusted
[MCP config](../../packages/mcp/README.md) and an approved mount.

```python
from pathlib import Path

from knolo_chat import KnoloChat, local_client


async def ask(config: Path, image_id: str, state_root: str, question: str):
    async with local_client(config) as client:
        host = KnoloChat(client, image_id=image_id, state_root=state_root)
        return await host.lookup(question)
```

For a [Magentic chat](https://magentic.dev/chat/), use
`chat = host.start(question)` inside the client context. The smoke uses
`chat.asubmit()` with a scripted model and `turn.aexec_function_call()`
to execute one `AsyncParallelFunctionCall`. Each `FunctionResultMessage`
keeps the original call and a separate receipt ID. Avoid indexing by
query text because the same query may appear more than once.

Keep the client open until the tool turn finishes. If you connect a real
model, the host controls where its messages go. Review the model's data
policy before passing any excerpts or receipt metadata to a provider.

## When a passage can be quoted

Use a trusted, static config for the whole session. `local_client` rejects
`autoRebuild` hooks and `maxHits` below 2 (the default is 8). The adapter
requests two hits to detect ambiguity. A cap of one can hide a second match.
The adapter quotes only a single returned hit in `all` mode. Knolo drops
unquoted stopwords and terms shorter than three characters, so an all-term
match need not be a literal phrase.

The lookup checks the receipt's image and state root, then calls
`knolo_get` for the exact byte range. A denied read, a different revision
or a mismatched excerpt fails the lookup. Other search modes and ambiguous
results keep the receipt ID and omit the excerpt.

The [replay helper](../../examples/magentic/replay.mjs) reopens the
configuration after the MCP session closes and runs `service.verifyReceipt`
on each query receipt. Keep the original image, policy and audit files for
later replay. Verification checks integrity and permissions. It cannot tell
whether the source is accurate.
