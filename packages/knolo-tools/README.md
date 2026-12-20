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

`textMatcher` in the plugin config sets the matcher `search` writes into its
plans. The default, `legacy-v1`, keeps plans and `openclaw-knolo-query-v1`
receipts byte-for-byte as before. `unicode-nfkc-v2` folds text with Unicode
17.0 `NFKC_Casefold`, so text stored decomposed (macOS file names, PDF
extraction, NFD-normalized pipelines) matches a composed query and a
combining mark never ends a word. Its receipts use the record version
`openclaw-knolo-query-v2`, and `verifyReceipt` rejects a receipt whose version
and matcher disagree. `unicode-nfkc-v2` requires an @knolo/core release that exports `KNOWLEDGE_TEXT_QUERY_MATCHERS_V1`;
with an older core, `KNOLO_CORE_SUPPORTS_UNICODE_NFKC_V2` is `false` and
`create` fails with a message that names the required core, while the default
matcher keeps working. In `unicode-nfkc-v2` mode the query is folded with the
frozen Unicode 17.0 fold that @knolo/core exports, never the host's
`normalize('NFKC')` or `toLowerCase()`, and `verifyReceipt` checks the query
text the same way. The public `KnoloTextMatcher`, `KnoloTextQueryV2`, `KnoloQueryPlanV2`,
and `KnoloQueryResultV2` types are declared here from `KnowledgeQueryPlanV1`
and `KnowledgeQueryResultV1`, so the generated type declarations compile
against an older @knolo/core with `skipLibCheck` off. Version skew: older @knolo/core releases without matcher support reject the `version: 2` plans that
`unicode-nfkc-v2` uses (see the [@knolo/core README](../core/README.md)).

The package requires Node 20 or newer and `@knolo/core` `^6.2.3`. It does not
download images, open a network connection, or import KAR, Cortex, coverage,
or composition. `@knolo/openclaw@0.1.0` stays on `@knolo/tools` `^0.1.0`.

`evaluateKite` and `verifyKite` re-read the pinned image and load
`@knolo/core/kite` for that call. The host sets `kite: true` on a mount when
its config has an empty `kite` object. The caller argument is the same
host-supplied identity. A verdict describes the contract, not real-world
truth. `BOUND_EXCEEDED` returns no certificate.
A clean install resolves that range to the published 0.1.0 package, because
`0.2.4` does not satisfy it. This tree stamps `@knolo/tools@0.2.4`. `@knolo/tools@0.2.3` stays published. `@knolo/tools@0.2.1` has no KITE evaluate or verify tools.
