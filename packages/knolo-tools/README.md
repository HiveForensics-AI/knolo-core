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

## Save a citation at search time

A host runs two searches before rendering a reply. The first receipt can
leave the active audit directory before the host decides which hit to cite.
A journal may keep an archived copy until it is pruned.
Use `searchWithCitations` if the host is allowed to keep a separate copy.
Use `search` for the ordinary result alone.

```js
const { result, sources } = await service.searchWithCitations(
  { query: 'refunds' },
  caller,
  256 * 1024
);
const source = sources.find((s) => s.receiptId === result.hits[0]?.receiptId);
if (source) {
  // Private host storage. Save the exact file, including the final newline.
  await saveForReview(source.bundle, source.answer);
}
```

The host supplies the caller and a total bundle budget from 1 to 16,777,216
UTF-8 bytes. Only pass `result` to the model. Each source includes the query,
principal and policy. Apply your own retention rules to saved copies. No
adapters or MCP tools turn this on.

For every successfully audited mount, including a miss, the service creates
a caller-redacted [portable bundle](../../docs/guides/receipt-bundle.md) in
memory, verifies it against the mounted image and cites those bytes. The
format matches `knolo receipt export --redact` without a publisher reference.
The extra replay costs time. Audit retention still runs. Cancellation, a
reload during the call, a failed write, an invalid bundle or insufficient
budget rejects the whole call. Earlier audit writes can remain.

The byte budget is per call. If the host chooses a passage after several
searches, keep a private map of sources for that turn keyed by `receiptId`.
Two questions can return the same object and byte range. Look up the receipt
of the chosen hit, then release the other copies. For a shared budget, deduct
every source's `bundle.byteLength` before the next sequential call.

One source covers the whole query on that mount, including the returned
ranges of other hits. Keep it only if you may retain that complete record.

Keep the image and the trusted citation separately. The citation identifies
the file. It does not establish that an answer is correct.

## Runtime and KITE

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
