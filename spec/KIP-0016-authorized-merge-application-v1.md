# KIP-0016: Authorized Merge Application V1

Status: foundation implementation

KIP-0016 applies an explicit resolution to a verified KIP-0015 merge plan.
The caller must provide exactly one local/remote decision for every conflict
and an authorization callback that approves the complete plan and normalized
resolution. The runtime verifies the plan against the supplied local, remote,
and ancestor images before invoking authorization.

An accepted resolution creates a new immutable image with both branch commits
as parents. The merge is constructed from the shared ancestor: branch-only
objects are retained, while event-target conflicts retain events only from the
selected side. Losing conflicting events are excluded from the merged ledger.
Roots and views are recomputed, and the resulting image is mounted and verified
before it is returned. Store-level merge methods persist only after successful
construction, so rejected, unresolved, or failed merges leave the current
snapshot unchanged.

When both branches use the default `lexical` view, either choice selects the
same derivation. Its root is computed from the merged image's unique object
IDs in ascending UTF-16 code unit order. If either branch supplies a custom
lexical root, normal view resolution applies. Other view keys resolve independently.

The authorization callback is host-injected; this KIP does not prescribe a
transport or authority protocol. Automatic conflict selection, remote writes,
and multi-writer coordination remain outside this release.
