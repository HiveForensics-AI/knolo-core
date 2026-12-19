# LangChain Python retriever

Run a LangChain retrieval chain over a local V5 Knowledge Image. The example uses the in-tree Python runtime, LangChain’s real [BaseRetriever](https://reference.langchain.com/python/langchain-core/retrievers/BaseRetriever) and [the public Glama fixture](../glama). The Python path needs no Node.js, model, service or credentials. The dependencies stay in this example.

## Run

From the repository root, in a fresh Python 3.11+ virtual environment, install the local runtime and the example dependencies. The next two commands run offline.

~~~sh
python -m pip install ./packages/core-python -r examples/langchain_python/requirements.txt
python examples/langchain_python/smoke.py
python -m unittest discover -s examples/langchain_python -v
~~~

The [smoke](smoke.py) pipes the retriever into a `RunnableLambda` and calls `batch`. It disables tracing and prints JSON references in input order.

| Query | Expected source |
| --- | --- |
| `annual enterprise` | `refunds.md` |
| `Knolo` | `overview.md` |
| `no_such_topic` | No documents |

## Use the retriever in a chain

In this example directory, or with [knolo_retriever.py](knolo_retriever.py) on the import path, pass the image and two values from a trusted pin.

~~~python
import json
from pathlib import Path

from langsmith import tracing_context

from knolo_retriever import KnoloRetriever

demo = Path("../glama")
pins = json.loads((demo / "pins.json").read_text(encoding="utf-8"))
retriever = KnoloRetriever(
    image_path=demo / "demo.v5",
    byte_sha256=pins["sha256"],
    state_root=pins["stateRoot"],
    top_k=5,
)
with tracing_context(enabled=False):
    for doc in retriever.invoke("monthly plans"):
        print(doc.metadata["source"], doc.id, doc.page_content)
~~~

- Construction checks the byte digest, mounts those same bytes and checks the state root. A running instance keeps that snapshot if the file is replaced. Create a new instance with the new pins to switch editions.
- `invoke`, `ainvoke`, `batch` and `abatch` use LangChain’s retriever interface. Each call returns fresh `Document` objects. The document ID is the V5 object ID. Metadata carries the source when available, object kind, byte digest, state root, query plan root and ordered result root.
- Each nonblank input becomes one literal in `FROM chunk SEARCH "…" LIMIT k`. The limit is an integer from 1 to 1000. The runtime matches all normalized search terms as substrings and returns deterministic EQL order. A blank query or no hits yields an empty list.

Use public UTF-8 text images whose contents the local process may read in full. This example runs the [Python query API](../../packages/core-python/README.md) directly. It does not enforce MCP access policies or generate MCP receipts. Use the [MCP workflow](../../docs/guides/pack-share-mount.md) when those are required. A query root identifies the retrieval result and cannot establish the truth of an answer.

## Optional cross-runtime check

If the TypeScript workspace is also installed and `@knolo/core` is built, run this from the repository root.

~~~sh
python examples/langchain_python/smoke.py | node examples/langchain_python/compare.mjs
~~~

The [comparison](compare.mjs) runs the three EQL searches independently in TypeScript and compares every returned object ID, source, kind and digest in order. It also checks the empty result. The Python tests separately cover callbacks, batch ordering, limits, escaped text and replaced files.

Licensed under [Apache-2.0](../../LICENSE).
