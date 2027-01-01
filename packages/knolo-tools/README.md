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

`exportReceiptBundle(receiptId, caller, options?)` is the in-process form of
`knolo receipt export` followed by `knolo receipt cite`. It reads a `qr_` query
receipt or an `er_` evidence receipt from the audit directory, builds the
`knolo-receipt-bundle-v1` envelope from the receipt and the mount policy,
checks it against the mounted image bytes with `verifyKnoloReceiptBundleV1`,
and returns `{ bundle, report, answer, serialized }`. `answer` is the
`knolo-verified-answer-v1` object over the UTF-8 bytes of `serialized`; a host
that writes `serialized` to a file unchanged gets the same citation as
`knolo receipt cite`. `redact: true` omits `caller` and `recordDigest` and
keeps the query text. `reference` sets `pack.reference` in
`publisher/slug@version` form. A query receipt uses
`authorization.principal` as the bundle principal; an evidence receipt uses
the mount principal. The caller must be listed in the mount's `agents`.
Nothing is written and no network is called. `buildReceiptBundle(record, { policy, principal?, reference?, redact? })` builds the same envelope from a
receipt record without reading files or verifying; pass its result to
`citeReceiptBundle` with the image bytes. A receipt is an integrity check. It
does not mean a claim is proven.

`evaluateKite` and `verifyKite` re-read the pinned image and load
`@knolo/core/kite` for that call. The host sets `kite: true` on a mount when
its config has an empty `kite` object. The caller argument is the same
host-supplied identity. A verdict describes the contract, not real-world
truth. `BOUND_EXCEEDED` returns no certificate.
A clean install resolves that range to the published 0.1.0 package, because
`0.2.5` does not satisfy it. This tree stamps `@knolo/tools@0.2.5`. `@knolo/tools@0.2.3` stays published. `@knolo/tools@0.2.1` has no KITE evaluate or verify tools.
