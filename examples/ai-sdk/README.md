# ai-sdk

`@knolo/ai-sdk` returns AI SDK tools for one pinned Knowledge Image. The host
owns the model. This smoke does not call one, and it does not read an API
key.

`@knolo/ai-sdk@0.1.3` is published. It needs Node.js 22 or newer and does not
run on the edge runtime.

Search keeps each remaining term as a whole word. Unquoted stopwords and terms shorter than 3 characters are dropped. A receipt is an
integrity check. It does not mean a claim is proven. `SATISFIED` means
evidence requirements were met.

A host that already speaks MCP can use the published server instead:

```bash
npx -y @knolo/mcp@0.2.6 --config /absolute/knolo-mcp.json
```

## Run the smoke

From the repository root:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/ai-sdk
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
node examples/ai-sdk/smoke.mjs
```

`prepare-fixture.mjs` writes a two-chunk image, a deny-default policy, and
`knolo-mcp.json` under a temporary directory. The fixture has no pinned
graph, so the tools are `knolo_search`, `knolo_get`, `knolo_verify`, and
`knolo_status`. The smoke searches for `enterprise refunds` and expects the
refunds excerpt and a `qr_` receipt id. It prints `modelCalled: false`.

The integration page is
[docs/integrations/ai-sdk.md](../../docs/integrations/ai-sdk.md). Package
details are in the
[`@knolo/ai-sdk` README](../../packages/ai-sdk/README.md).

## Show a quote in chat and check it again later

A search for `workshop refunds` can return two policies, one for regular
workshops and one for rush bookings. If the agent picks the regular policy
and quotes the rush deadline, the host should withhold the source. The
[offline test](../../packages/ai-sdk/test/quote-source.test.mjs) tries that
mistake, sends a correct quote through the AI SDK 7 chat transport and
checks it again after another search evicts the original audit file.

After the build above, run the test from the repository root.

```bash
node --test packages/ai-sdk/test/quote-source.test.mjs
```

Try the [source adapter](quote-source.mjs) with the support fixture above.
Run this in the same shell with `KNOLO_MCP_CONFIG` still set. The local
selector stands in for a host choosing an excerpt.

```bash
node --input-type=module <<'NODE'
import { createUIMessageStream, readUIMessageStream } from 'ai';
import {
  knoloQuoteSource,
  replayKnoloQuote,
} from './examples/ai-sdk/quote-source.mjs';

const host = {
  configPath: process.env.KNOLO_MCP_CONFIG,
  imageId: 'support-policy',
};
const archive = new Map();
const stream = createUIMessageStream({
  async execute({ writer }) {
    const source = await knoloQuoteSource({
      ...host,
      query: 'enterprise refunds',
      choose: ([hit]) => ({ id: hit.id, quote: 'within 30 days' }),
      archive: (digest, bytes) => archive.set(digest, bytes),
    });
    if (source) writer.write(source);
  },
});
for await (const message of readUIMessageStream({ stream, terminateOnError: true })) {
  const [source] = message.parts;
  const { citation } = source.providerMetadata.knolo;
  const raw = archive.get(citation.bundleSha256);
  console.log(await replayKnoloQuote({ ...host, source, raw }));
}
NODE
```

The example prints `within 30 days`. The selector gets fresh IDs and search
excerpts. It can return `null` to abstain. This host also abstains on empty,
partial and OR results. A proposed quote must appear exactly once in the
selected excerpt. The host checks read access with `knolo_get`, replays the
query and waits for the archive write before returning a `source-document`
part. On error, omit the source and keep error details on the server.

Render `source.providerMetadata.knolo.quote` as plain text. Its `start` and
`end` are UTF-8 byte offsets, with `end` excluded. Keep the original source
part with the server's chat record. On restore, use that record, the same
pinned mount and the exact archived bytes. Replay checks the selected text
against the recorded search range. It cannot establish who selected the
text or whether the answer follows from it.

Replace the in-memory map with private storage for a persistent chat. The
[receipt bundle](../../docs/guides/receipt-bundle.md) includes the query,
caller and policy. Only the quote, its location and the
[citation](../../docs/guides/verified-answer.md) travel in the source part.
