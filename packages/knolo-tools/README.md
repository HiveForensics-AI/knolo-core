# @knolo/tools

`@knolo/tools` is the host-agnostic service behind Knolo's read-only adapters.
`@knolo/openclaw`, `@knolo/mcp`, `@knolo/ai-sdk`, and `@knolo/mastra` import it. The package pins a local V5
Knowledge Image by file SHA-256 and state root, checks the policy root at
load, and writes a replayable query receipt before search results are
returned.

Caller identity is an argument of `search`, `get`, `verify`, `status`, and
`readAuthorizedMount`. The host must supply that identity from its own
configuration or attestation. Tool arguments are not a caller.

`verify(imageId, caller)` returns `policyRoot` alongside `stateRoot` and
`commitDigest` for each verified image. Hosts can compare this root with
`knowledgePolicyRootV5(expectedPolicy)` without exposing the rules or the
policy file path. A changed policy that no longer matches the image fails
verification with `IMAGE_INVALID`.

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

## Fit search results into a JSON byte limit

A host may need to fit a response into one message. Per-excerpt limits
cannot account for receipts, other images, or escaping in the JSON body.
Pass the unmodified service result to `fitSearchJson` before sending it.

```js
import { fitSearchJson } from '@knolo/tools';

const result = await service.search({ query: 'parcel' }, caller);
const reply = fitSearchJson(result, 8192);
if (reply.ok) {
  sendBody(reply.json, { omittedHits: reply.omittedHits });
} else {
  requestLargerBudget(reply.minimumBytes);
}
```

The budget covers only the compact UTF-8 JSON string. Send it directly,
report omissions separately, and allow for transport framing. A model
token limit needs its own tokenizer. The helper keeps all receipt references,
including misses, and the first hit from each image that returned hits.
If these cannot fit, it reports their exact combined size with the envelope.
It tries further hits one rank at a time across images in first-seen order.
When one hit is too large, that image's remaining hits are skipped. Output
keeps the original order, excerpts and byte ranges. Receipts still describe
the full search. No new search or audit write occurs.
