# aisuite

An [aisuite](https://github.com/andrewyng/aisuite) agent can request one
quote without choosing a filesystem path, mount, policy or object ID.
The [example](../../examples/aisuite/README.md) exposes a single Python
callable, `knolo_quote(query)`, for a host-selected revision. It uses
the checkout's MCP server and CLI. Follow the example setup first.

## Use a trusted mount

Run this from `examples/aisuite` with the environment activated. Use an
absolute config path and the ID of an authorized mount in that config.
The [MCP guide](../../packages/mcp/README.md) describes the required pins,
principal, policy and audit directory.

```python
from pathlib import Path
from aisuite.utils.tools import Tools
from knolo_tool import knolo_tool

with knolo_tool(Path("/absolute/knolo-mcp.json"), "support-policy") as quote:
    tools = Tools([quote])
    result = tools.execute({
        "function": {
            "name": "knolo_quote",
            "arguments": {"query": "enterprise refunds"},
        }
    })[0]
    print(result)
```

An existing synchronous aisuite completion loop can use `tools=[quote]`
inside that context. Keep calls sequential and close the context before
changing the pin. No completion is needed for the smoke. A provider could
receive the returned evidence if you choose to use one.

## What the host checks

The adapter discovers only the three wrappers it needs. It checks the
mount against the initial SHA-256 and state root, requests one search hit,
then reads its exact span with `knolo_get`. A missing hit or a match other
than `all` returns `no_full_match` with no quote. This deliberately excludes
OR queries reported as `any`. An all-term match does not imply the words
are adjacent. The adapter requires the read content to equal the excerpt.

aisuite 0.2.0 returns the first text item even on an MCP error. The
adapter raises `EvidenceError` for error text, including an unavailable
audit log. Treat any exception as a failed lookup. Never use an exception
message as evidence.

An object can match even if the returned prefix contains none of the
terms. After CLI export and verification, the adapter checks the recorded
object and span. A local Node helper compares the original query with
the receipt using the server's JavaScript NFKC and whitespace rules.
It runs the verified plan's nonempty all-term text query on the exact
excerpt in a temporary in-memory V5 image. This reuses Knolo's whole-word
and quoted-phrase matcher after stopword removal. The helper does not
extend the span or issue a new receipt. Missing terms yield only
`excerpt_incomplete`. A successful check lets the CLI cite the original
search bundle and the tool return the quote, anchor, receipt ID and citation.

This favors reviewable answers over high throughput. The citation checks
query integrity. It cannot establish the truth of the quote or a generated
answer. The temporary bundle is removed on return. The server audit record
contains the query. Keep that log local and [export the receipt](../guides/receipt-bundle.md)
before audit rotation if you need a portable copy.
