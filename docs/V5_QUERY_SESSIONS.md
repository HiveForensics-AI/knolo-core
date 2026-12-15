# Reusing verified V5 query snapshots

`createKnowledgeQuerySessionV5` is a Node and browser runtime API for hosts
that query the same image repeatedly. Construction copies and verifies the
image once. Each `query()` evaluates against that private snapshot without
remounting the image or revalidating an optional index supplied at creation.

```ts
import {
  createKnowledgeQuerySessionV5,
  verifyKnowledgeQueryResultV5,
} from '@knolo/core';

const session = createKnowledgeQuerySessionV5(imageBytes);
const result = session.query('FROM chunk SEARCH "refunds" LIMIT 8');
verifyKnowledgeQueryResultV5(imageBytes, result);
```

`KnowledgeQuerySessionV5` exposes `stateRoot`, `commitDigest` and
`query(expressionOrPlan)`. It uses the ordinary EQL parser and evaluator,
including scalar filters, text matching, relevance ranking, joins, ordering,
limits and deterministic roots. Existing query and replay APIs retain their
verification behavior. A session result has the same format and can be stored
in existing query histories and receipts.

## Ownership and replacement

Construction accepts V5 bytes, an `ArrayBufferLike`, or a mounted image. For a
mounted image it reads the serialized bytes, verifies them and ignores mutable
object wrappers. Typed inputs are copied into a separate allocation, including
Node Buffers and typed-array subviews. Shared buffers are copied before
verification; a concurrent write that makes the captured bytes invalid causes
construction to fail.

An optional `KnowledgeQueryIndexV1` is copied and verified against the private
image. Invalid roots, stale indexes and postings that do not match the image
are rejected. The session exposes neither its objects nor its index. Changing
the caller's input, metadata or index after construction cannot change the
session. Query results contain fresh hit arrays; changing a previous result
does not change subsequent queries. Supplied plan objects retain the ordinary
query API's result representation and are not cached across calls.

A session remains at its initial state root. To adopt another image, construct
and validate a replacement before assigning it to the host's current session:

```ts
let current = createKnowledgeQuerySessionV5(initialBytes);
const replacement = createKnowledgeQuerySessionV5(nextBytes);
current = replacement;
```

Failed construction leaves the host's previous session available. Hosts own
file watching, pin validation, publication and concurrency decisions. Sessions
do not access files, start timers or use a global cache.

## Policy and resource limits

The session computes query results. A result does not grant read permission
or establish a caller identity. Hosts must continue applying their policy and
authorization checks. Session roots and query-result roots have their existing
integrity meaning; they do not establish claim truth or issuer authenticity.

Construction retains serialized image bytes and parsed records, plus optional
index data. It temporarily allocates copies during verification. Hosts must
enforce input-size limits and account for overlapping old and new sessions
during replacement. Drop session references when their snapshots are no longer
needed so the runtime can reclaim them. Query evaluation still performs its
existing filtering, text matching, sorting and JOIN work.

## Verification and benchmark

```sh
npm run build --workspace @knolo/core
node --test packages/core/test/knowledge-query-session-v5.test.mjs
npm run benchmark:query:sessions
```

The benchmark constructs 512 synthetic chunks, runs equality queries through
ordinary and session APIs with and without an index, and asserts complete
result equality. It records construction separately, uses two warmup rounds
followed by nine alternating samples, and reports median times and full-image
slices per query. The test suite checks copy behavior without timing thresholds.

Example Windows x64, Node 22.14.0, 825,630-byte image, eight hits:

| Path                      | Median query time | Full-image slices per query |
| ------------------------- | ----------------: | --------------------------: |
| Ordinary query            |        137.324 ms |                           1 |
| Ordinary query with index |        181.633 ms |                           1 |
| Session query             |          0.345 ms |                           0 |
| Session query with index  |          0.352 ms |                           0 |

Construction was 144.294 ms without an index and 226.534 ms with an index.
These numbers describe this synthetic equality-query workload on one machine.
They exclude session construction from query timing. Images, query shapes,
runtime load and retained memory determine the practical tradeoff. The ordinary
API remains appropriate for a single query or a fresh input on every call.
