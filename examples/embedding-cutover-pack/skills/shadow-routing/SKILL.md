---
name: shadow-routing
description: Validate isolated old and target paths before embedding cutover.
---

# Shadow routing

An application sends raw search text through two independent query encoders,
then queries the matching old and candidate index generations. This is a
shadow test; the candidate answer does not reach production users.

## Atomic routing gate

Keep encoder revision, index identity and distance operator together in an
immutable routing record. Check both shadow routes for this tuple and reject
a cross-wired old encoder, a shared generation or a stale alias. Switch
the complete route as one operation rather than updating the encoder and
index independently. If the infrastructure cannot switch the tuple atomically,
drain old traffic or use a versioned route, so in-flight requests remain
paired with their original index.

Validate access-control filters, top-k relevance against a labeled query
set, p95 latency and error rate as separate rollout gates. Result overlap
alone is not a quality measurement; different rankings could be reasonable.
The executable example tests identity, not quality or live database routing.

Further reading: [Qdrant embedding model migration](https://qdrant.tech/documentation/tutorials-operations/embedding-model-migration/).
