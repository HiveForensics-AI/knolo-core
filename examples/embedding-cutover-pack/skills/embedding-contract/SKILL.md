---
name: embedding-contract
description: Diagnose incompatible embedding contracts before switching search traffic.
---

# Embedding contract

Equal dimensionality is not a compatibility guarantee. Two embedding models
can assign unrelated meanings to the same coordinate. An embedding contract
records model identifier, immutable revision, dimensions, normalization,
distance metric, and input-format revision (including document/query encoding
conventions). A mutable alias is not sufficient to identify a model revision.

## Contract identity gate

Compare the planned contract against the query encoder, the index metadata
and each indexed record's recorded contract. Reject same-dimensional vectors
from a different model, or records encoded before an input-format change.
A metric change also requires an explicit compatibility analysis and an index
that supports the selected operator; do not infer safety from equal dimensions.

Collect these fields from the actual running encoders and index generation,
not the configuration you hoped to deploy. Quarantine incompatible rows.
Re-embed from source content with the target contract; never relabel old
vectors as new. Only open the gate when the active query route and all
candidate records agree with the planned target.

In this pack, revision and input format strings denote immutable,
application-local identities, not vendor-guaranteed versions.

Further reading: [pgvector index distance operators](https://github.com/pgvector/pgvector#hnsw),
[Qdrant embedding model migration](https://qdrant.tech/documentation/tutorials-operations/embedding-model-migration/).
