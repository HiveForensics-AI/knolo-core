# KIP-0021: Query indexes and history v1

Status: foundation implementation

This contract adds deterministic read acceleration and auditable query history
to the V5 read-only EQL surface. It does not add query mutation, embedded
expressions, authorization decisions, or a network query service.

## Query index

`KnowledgeQueryIndexV1` is derived from one Knowledge Image state root and
contains sorted object IDs, kind postings, and scalar field postings for `id`,
`kind`, and scalar `meta.<key>` values. Postings contain strictly sorted,
unique object IDs. The index root is:

```text
SHA-256("knolo:query-index:v1\0" || canonical_cbor({
  fieldPostings, kindPostings, objectIds, stateRoot, version: 1
}))
```

An index must verify against the image state root and its complete derived
contents before it can be used. Query evaluation still applies the existing
full EQL matching and ordering rules; the index only narrows safe candidates.
Text search remains semantically checked by the query evaluator.

## Owned query sessions

`createKnowledgeQuerySessionV5(input, index?)` creates an explicit reusable query
session from serialized V5 bytes or a mounted image's bytes. Construction copies
the input before parsing and verification. The optional index is copied and
verified against that private image. Mutable wrapper fields are never trusted.

The returned `KnowledgeQuerySessionV5` exposes fixed `stateRoot` and
`commitDigest` values and `query(expressionOrPlan)`. Queries use the same plan
validation, matching, joins, ordering, limits, hit layout and digest domains as
`queryKnowledgeImageV5`. Repeated queries retain the privately owned image and
index instead of remounting or revalidating caller-owned data. Results remain
verifiable with `verifyKnowledgeQueryResultV5`.

The session never exposes its owned image, objects or index. Mutating caller
bytes, metadata or postings after construction cannot change its state. Each
query produces fresh result containers. A session is a fixed snapshot; hosts
must create and publish a new one when adopting another image. No global cache,
automatic refresh, disk persistence or policy decision is introduced. Existing
public query and replay entry points continue to verify their input on each
call.

Construction retains image bytes and parsed records, plus optional index data,
for the lifetime of the session. Hosts are responsible for image-size limits
and releasing references when replacing sessions. This trades retained memory
and initial verification for lower repeated-query cost.

## Query history

`KnowledgeQueryHistoryV1` is an append-only sequence of verified query records.
Each record stores the query plan, state root, plan root, result root, sequence,
timestamp, and an entry root. Timestamps cannot move backward. The history root
is derived from the ordered entry list using the `query-history` domain, while
each entry uses `query-history-entry`.

History records preserve verifiable query intent and result identity without
claiming to preserve the result payload itself. A caller that needs the hits
must retain or recompute the corresponding verified image and query result.

## Node persistence

`DurableKnowledgeQueryIndexStoreV5` and
`DurableKnowledgeQueryHistoryStoreV5` use exclusive lock files and temporary
file plus flush/rename writes. Existing artifacts are decoded and verified
before opening; failed opens release their newly acquired lock. Index refresh
rebuilds the index for a new state root and adopts it only after persistence.

Persistent indexes and history are local read-side artifacts. Multi-process
coordination and distributed query caches remain host-level concerns. Query
authorization is defined by the authority KIPs, and KIP-0026 defines the
read-only Studio management view over verified index/history state.
