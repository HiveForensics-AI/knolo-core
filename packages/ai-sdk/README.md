# @knolo/ai-sdk

`@knolo/ai-sdk` builds Vercel AI SDK tools for read-only Knolo search, verify,
KAR, and Cortex, and a middleware for models that do not call tools. `@knolo/ai-sdk@0.1.3` is published. It depends on
`@knolo/core` `^6.2.3` and `@knolo/tools` `^0.2.2`. `@knolo/ai-sdk@0.1.0` does not include the KITE host tools. The license is Apache-2.0.

The peer dependency is `ai` `^7.0.0`. Engines ask for Node.js 22 or newer,
matching that package. Knolo does not run these tools on the edge runtime,
and Knolo does not call a model. The host owns the model and passes the tools
to it.

```js
import { knoloTools } from '@knolo/ai-sdk';

const tools = await knoloTools(config);
```

`knoloTools` accepts the same object as `knolo-mcp.json`. Paths are absolute.
A bad image pin, graph pin, or policy root throws before any tool is
returned. `loadKnoloAiSdkConfigFile(path)` reads an absolute config file. A
relative path throws `QUERY_INVALID: Knolo config path must be absolute.`
Invalid JSON throws `IMAGE_INVALID: Knolo config is not valid JSON.`

This function does not watch files. After a pin change, call `knoloTools`
again. A server started from `@knolo/mcp` with a config path is the one that
reloads changed files.

## Tools

Without a `kar` block the tools are `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also adds
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. An empty
`kite` block adds `knolo_kite_evaluate` and `knolo_kite_verify`. A KITE
verdict describes that contract, not real-world truth. `SATISFIED` stays a
KAR word. A matching certificate is an integrity check.

Caller identity is `agentId` in the config, default `mcp`. Tool arguments
cannot set it. This adapter does not add a session id.

`knolo_search` lowercases the query, keeps a quoted phrase as one whole
phrase, and treats unquoted `OR` as any remaining term. Unquoted stopwords and
terms shorter than 3 characters are dropped. Each kept term must appear as a
whole word. `match` is `all`, `any`, `partial`, or `none`. EQL `SEARCH` is a
different matcher: every space-separated term is a substring. `knolo_search`
writes an `openclaw-knolo-query-v1` receipt before it returns hits. Receipt
ids from search use the `qr_` prefix. KAR and Cortex
receipts use `er_`. A receipt is an integrity check. It does not mean a claim
is proven.

`SATISFIED` from `knolo_kar_evaluate` means evidence requirements were met.
It does not mean a claim is proven. Cortex verification checks that the trace
matches the image. It does not mean the answer is true.

A policy denial throws `ACCESS_DENIED`. An unwritable audit directory throws
`AUDIT_UNAVAILABLE` and returns no hits. Other closed failures use
`IMAGE_INVALID`, `IMAGE_UNAVAILABLE`, `NOT_FOUND`, `QUERY_INVALID`, or
`STATE_ROOT_MISMATCH`. Each thrown message is `CODE: text`, the same text the
MCP tool returns for that input and image.

## Without tool calls

A model that cannot call tools, such as many small local ones, can still
answer from an image. `knoloMiddleware` searches the last user message before
each model call and puts the passages it finds in front of it:

```js
import {
  createUIMessageStreamResponse,
  streamText,
  toUIMessageStream,
  wrapLanguageModel,
} from 'ai';
import { knoloMiddleware } from '@knolo/ai-sdk';

const model = wrapLanguageModel({
  model: localModel,
  middleware: await knoloMiddleware(config, { limit: 4 }),
});
const result = streamText({ model, messages });
return createUIMessageStreamResponse({
  stream: toUIMessageStream({ stream: result.stream, sendSources: true }),
});
```

`config` is the same object as for `knoloTools`. `limit` is the number of
passages per image, default 4 and at most `maxHits`. `imageIds` selects images.
Only the first 512 bytes of a message are searched.

The passages are numbered, and the model is asked to cite them like `[1]`. They
come back in order in `result.sources`, and as `source-document` parts of a chat
message when `sendSources` is set. `providerMetadata.knolo` of a source has the
passage number, image id, object id, state root, and receipt id. A source is a
passage the model was given. It does not mean the answer uses it.

Every model call with a search writes a receipt. A message without a match
reaches the model unchanged. A failed search throws the same errors as the
tools, and the model is not called.

## MCP alternative

A host that already has an MCP client can launch the published server:

```bash
npx -y @knolo/mcp@0.2.6 --config /absolute/knolo-mcp.json
```

That command is stdio. This package does not start it and does not open a
port.

The example is [`examples/ai-sdk`](../../examples/ai-sdk/README.md). The
integration note is [Vercel AI SDK](../../docs/integrations/ai-sdk.md). Pins
and receipts come from [`@knolo/tools`](../knolo-tools/README.md).
