# @knolo/tools

`@knolo/tools` is the host-agnostic service behind Knolo's read-only adapters.
`@knolo/openclaw`, `@knolo/mcp`, `@knolo/ai-sdk`, and `@knolo/mastra` import it. The package pins a local V5
Knowledge Image by file SHA-256 and state root, checks the policy root at
load, and writes a replayable query receipt before search results are
returned.

Caller identity is an argument of `search`, `compareSearch`, `get`, `verify`,
`status`, and `readAuthorizedMount`. The host must supply that identity from its own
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
`0.2.4` does not satisfy it. This tree stamps `@knolo/tools@0.2.4`. `@knolo/tools@0.2.3` stays published. `@knolo/tools@0.2.1` has no KITE evaluate or verify tools.

## Check retrieval before replacing a pack

Mount both releases under distinct IDs and give the same host caller access to
both. For example, a support runbook can still return hits for “annual refunds”
after an edit while matching only “refunds”. With an existing
`KnoloOpenClawService` and a trusted `caller`, flag that change in CI:

```js
const report = await service.compareSearch(
  {
    baselineImageId: 'support-current',
    candidateImageId: 'support-next',
    query: 'annual refunds',
    limit: 3,
  },
  caller
);
if (!report.samePolicy || !report.samePrincipal) {
  throw new Error('Review the changed access rules before comparing content.');
}
if (report.lostAllHits || report.fellBackToPartial) {
  console.error(report.baseline.receiptId, report.candidate.receiptId);
  process.exitCode = 1;
}
```

Each mount gets the full limit in its own search. `lostAllHits` means the
caller went from at least one hit to none. `fellBackToPartial` records an
`all` to `partial` transition. Two empty searches set neither flag.
`ranks` lists each returned object ID once, in baseline order followed by new
IDs in candidate order. Ranks start at 1. A null rank means the ID was absent
from that side's returned window. An edit can change the ID, and an unchanged
object can move below the cutoff.

The report omits excerpts, query text and caller details. Ordinary local audit
records still contain the query and caller. Both receipts are replayed after
both writes, which re-reads each pinned image. Allow space for two records
and their combined bytes. A missing receipt (`NOT_FOUND`), failed replay or
reload aborts the comparison. Writes are independent and remain subject to
normal audit rotation. Replay checks integrity and cannot judge answer quality.
