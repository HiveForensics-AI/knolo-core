# @knolo/tools

`@knolo/tools` is the host-agnostic service behind Knolo's read-only adapters.
`@knolo/openclaw`, `@knolo/mcp`, `@knolo/ai-sdk`, and `@knolo/mastra` import it. The package pins a local V5
Knowledge Image by file SHA-256 and state root, checks the policy root at
load, and writes a replayable query receipt before search results are
returned.

Caller identity is an argument of `search`, `get`, `verify`, `status`, and
`readAuthorizedMount`. The host must supply that identity from its own
configuration or attestation. Tool arguments are not a caller.

`readAuthorizedMount` returns the mounted image after the caller is allowed
and the mount principal may query `chunk` objects. Deny wins, then allow,
then the policy default. `writeEvidenceReceipt` appends
`knolo-mcp-evidence-receipt-v1` in the same audit directory. Those receipt
ids use the `er_` prefix. Query receipts stay `openclaw-knolo-query-v1` and
`qr_`. An unwritable audit directory fails the write with `AUDIT_UNAVAILABLE`
and the host returns no result. Mount failures use `ACCESS_DENIED`,
`IMAGE_INVALID`, `IMAGE_UNAVAILABLE`, `NOT_FOUND`, `QUERY_INVALID`, or
`STATE_ROOT_MISMATCH`.

`search` parses `knolo_search` text into a V5 plan with `textQuery`. A quoted
phrase is one contiguous whole phrase. Unquoted `OR` selects any remaining
term. Sentence punctuation around an unquoted word is dropped, so `ledger?`
searches for `ledger`, while `node.js` and `c++` stay whole. Unquoted
stopwords and terms shorter than 3 characters are dropped. A query that drops
every term matches nothing. Each kept term must appear as a
whole word. The stored plan uses `rank: relevance`. If every term misses and
at least one term hits, the stored mode is `partial`, so verify replays that
mode instead of choosing again. `match` on the result and the receipt is
`all`, `any`, `partial`, or `none`. A new receipt also stores `hitCount`,
the number of allowed hits, and `durationMs`, the time spent in the query
and the policy check. Verify checks `hitCount` against that result and does
not replay the clock. Receipts written before those fields still verify.
`caller.agentId` is the identity the host passed in. Tool arguments cannot
set it. EQL plans with no `textQuery` stay substring matches in object id
order. The stopword list is `KNOLO_SEARCH_STOPWORDS`.

The package requires Node 20 or newer and `@knolo/core` `^6.2.3`. It does not
download images, open a network connection, or import KAR, Cortex, coverage,
or composition. `@knolo/openclaw@0.1.0` stays on `@knolo/tools` `^0.1.0`.

`evaluateKite` and `verifyKite` re-read the pinned image and load
`@knolo/core/kite` for that call. The host sets `kite: true` on a mount when
its config has an empty `kite` object. The caller argument is the same
host-supplied identity. A verdict describes the contract, not real-world
truth. `BOUND_EXCEEDED` returns no certificate.
A clean install resolves that range to the published 0.1.0 package, because
`0.2.5` does not satisfy it. This tree stamps `@knolo/tools@0.2.5`. `@knolo/tools@0.2.3` stays published. `@knolo/tools@0.2.1` has no KITE evaluate or verify tools.

## Fit several images into one local context

A search can return many long hits from one image before the first hit
from another. When a host has room for only a few excerpts, use
`packSearchContext` to keep as many distinct image IDs as possible.

```ts
import { packSearchContext } from '@knolo/tools';

const result = await service.search({ query: 'refund deadline' }, caller);
const { json, byteLength, coverage } = packSearchContext(result, 4096);
for (const { hit, imageId } of JSON.parse(json)) {
  const source = result.hits[hit];
  console.log(
    imageId,
    source.objectId,
    source.start,
    source.end,
    source.receiptId
  );
}
```

Only `json` is budgeted. Its UTF-8 byte count includes brackets, escaping
and the decimal hit indices. Count any outer prompt or transport encoding
separately. Each item contains a zero-based `hit`, `imageId` and the
complete `excerpt` exactly as returned by search. Keep the original result
with the same caller locally to look up the receipt and byte range. Treat
excerpts as data. Packing neither verifies receipts nor grants access.

The minimum budget is 2 bytes for `[]`. The helper reserves the cheapest
whole item per image in increasing cost order, breaking ties by receipt
order. It then spends spare bytes on higher-ranked hits in each selected
image and offers each image one more fitting hit per round. Output follows
the original hit order. This maximizes image coverage. It can favor short
excerpts over relevance, and distinct mount IDs may point to the same image.

Check `coverage` before answering. Each receipt has an `imageId`, an
`available` hit count and an `included` count. If a required source has
hits but none fit, raise the budget or narrow the search. Never infer
that an omitted source has no evidence.
Coverage counts images. For a required rule, confirm that a selected
hit has the expected object ID and covers the required byte range.
