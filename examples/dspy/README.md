# DSPy retrieval with a local V5 image

Use the [KnoloRetriever module](knolo_retriever.py) in a DSPy pipeline before
answer generation. A query may be one string or a list of search rewrites.
No model, embeddings service, Node runtime or API key is required.

## Run the offline tests

From the repository root in a fresh Python 3.11 environment:

```sh
python -m pip install ./packages/core-python -r examples/dspy/requirements.txt
python examples/dspy/smoke.py
```

The [tests](smoke.py) exercise the real DSPy module and the pinned
[Glama image](../glama/README.md). They cover pin failures, invalid queries,
no matches, deterministic ordering and fusion of repeated evidence.

## Example

From this directory:

```python
import json
from pathlib import Path
from knolo_retriever import KnoloRetriever

demo = Path("../glama")
pins = json.loads((demo / "pins.json").read_text())
search = KnoloRetriever(demo / "demo.v5", digest=pins["sha256"],
                        state_root=pins["stateRoot"], k=2)
result = search(["annual", "refunds", "receipt"])
for object_id, passage in zip(result.object_ids, result.passages):
    print(result.state_root, object_id, passage)
```

The first passage contains the enterprise refund window. Each distinct trimmed
query contributes up to k lexical chunk matches. A document at rank r receives
1 / (60 + r) per matching query. The top k combined scores win, with ties
broken by object ID. Keep the parallel object IDs and state root alongside
the passages when displaying sources. Queries beginning with `FROM ` would
invoke EQL in the Python runtime and are rejected by this adapter.

Use trusted pins supplied independently of the image. This example reads
**all** chunks available in a local file. It provides neither per-user access
policy nor audit receipts. For policy-controlled content use the
[Knolo MCP server](../../packages/mcp/README.md). Review retrieved text
before sharing it with any external model.

Apache-2.0
