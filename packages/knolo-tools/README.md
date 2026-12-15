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

## Concurrent receipt retention

Query and evidence receipts share `maxAuditRecords` and `maxAuditBytes` in
`auditDir`. Writers in this version coordinate through filesystem tickets,
including separate service instances and Node processes using the same local
directory. Directory aliases use the same coordination. All writers sharing
the directory must run a version with this protocol and use consistent
retention limits.

The service fully stages a receipt before acquiring exclusive access. The
lock covers enumeration, capacity calculation, publication, and removal of
the selected older receipts. It publishes the prepared file with an atomic
rename before pruning, then releases its ticket. Each successful transaction
leaves the committed receipt files within both limits. An unlocked directory
listing can briefly see the new receipt alongside older records during the
transaction. Readers do not receive a multi-file snapshot.

Waiting for exclusive access is bounded to 10 seconds and uses a monotonic
clock. Contention returns `AUDIT_LOCK_TIMEOUT`, distinct from
`AUDIT_UNAVAILABLE` for storage, publication, or pruning failures. Both fail
the search or evidence call without returning a successful result. A receipt
larger than the configured byte limit is rejected before publication or
pruning. Staging files and ticket files are not receipt records.

Ticket records are private `.knolo-audit-<host>-<pid>-<uuid>.lock` files with
immutable `.ready` records. Registrations without a `.ready` sibling identify
writers still choosing a ticket. Each acquisition has a unique name, so abandoned-owner
cleanup cannot remove a successor's ownership. Ticket age is never used to
take a lock away from a live process. The ordering follows the
[bakery algorithm](https://lamport.azurewebsites.net/pubs/bakery.pdf), with
atomic file publication and local process-death checks.

When the OS reports that a local owner PID no longer exists, a waiting writer
removes that owner's ticket files and continues. This also covers a process
terminated before it published its chosen ticket. A paused writer, a reused
PID, or an owner whose liveness cannot be established is treated as active.
It can cause a bounded timeout rather than an unsafe takeover.

Use a local filesystem with coherent directory listings and atomic
same-directory rename, with all writers on the same host and PID namespace.
Linux PID namespace identity is included when `/proc` is available. This is
not a distributed lock for network filesystems or different containers/PID
namespaces. Foreign or unverifiable ownership requires operator recovery:
stop all writers, confirm the records are abandoned, then remove only the
matching ticket record and its `.ready` or `.preparing` siblings. Do not
remove live ownership merely because its timestamps are old.

An I/O failure after publication can leave the new receipt committed and a
partially completed prune. The call reports `AUDIT_UNAVAILABLE`; it does not
roll back the pruning batch, and the limits may remain exceeded until a
later successful transaction. Full replacement/rollback preservation is a
separate guarantee. Process termination can also leave a staged receipt;
stale staging-file cleanup is separate from lock recovery. Receipt formats,
digests, and replay semantics are unchanged.

## Search and evidence tools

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
