# Pinned V5 search with Sentry for Python

An agent gets no evidence. Did the question miss, did the host mount the wrong image, or was the file unreadable? This example traces one local tool call and lets the caller tell those cases apart.

## Run the offline smoke test

From the repository root in a Python 3.10+ virtual environment:

```sh
python -m pip install ./packages/core-python -r examples/sentry-python/requirements.txt
python examples/sentry-python/smoke.py -v
```

The test uses the [shared V5 fixture](../../conformance/v5/knowledge-image-v5.fixture.base64) and the expected root from [golden.json](../../conformance/v5/golden.json). The real Sentry SDK sends its span envelopes to an in-memory transport. The run needs no model, Sentry account, network access or project DSN after installation.

## Use the tool

The host configures the [Sentry SDK](https://docs.sentry.io/platforms/python/agent-tracing/manual-instrumentation/) and calls `search` inside its existing trace. Keep the expected root in trusted host configuration, separate from the file being mounted. Pass it as a keyword argument. The agent only supplies the query.

```python
from knolo_tool import search

def find(query):
    return search(image_bytes, query, expected_root=configured_root)
```

The `execute_tool knolo_search_v5` span owns a mount span and, if the pin matched, a query span. Group tool calls by `knolo.outcome`.

| Outcome | What the caller receives | What to check |
| --- | --- | --- |
| `hit` | Original lexical list or EQL result with hits | Read the selected objects |
| `empty` | Successful result with zero hits | Try a different question or inspect the source coverage |
| `pin_mismatch` | `PinMismatch` | Compare the host pin to the intended release |
| `invalid_image` | Original `InvalidKnowledgeImageError` | Check the local file and restore a valid copy |
| `invalid_query` | Original query `ValueError` | Correct the expression |

Only successful searches carry `knolo.mode` and `knolo.hits`. The tool sets fixed names, outcome codes and counts. It never adds the query, text, file path, object IDs or state root. The smoke test also filters span attributes and verifies the emitted envelopes, including a caller-supplied marker. An existing host controls its own integrations, error capture and logging. Review those separately before exporting traces.

The pin identifies the selected state. It does not establish that an answer is true. This example uses the [read-only Python runtime](../../packages/core-python/README.md) and produces no portable receipt.
