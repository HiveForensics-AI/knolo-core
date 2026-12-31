# Which edition says 14 days?

An editor wants to quote the enterprise refund window. In the
[published handbook](../glama/docs/refunds.md), **enterprise refunds** and
**within 14 days** both appear in the same chunk. The 14 days apply to
monthly plans on the next line. In the [draft](draft.mjs), the two plans
swap deadlines.

One [Chatlas](https://posit-dev.github.io/chatlas/) session can check both
editions. Each local Knolo server calls its image `manual`. Both searches
return `match=all`. Only one edition has a line the editor can quote.

| Edition | Phrases | Result |
| --- | --- | --- |
| Published | enterprise refunds · within 14 days | Decline with `no_line` |
| Draft | enterprise refunds · within 14 days | Annual enterprise refunds are available within 14 days. |
| Published | enterprise refunds · within 30 days | Annual enterprise refunds are available within 30 days. |

## Run the comparison

From the repository root, use Node.js 22.12+ and a Python 3.12 virtual
environment. Install dependencies once. The build and smoke run locally.

```sh
npm ci
python -m pip install -r examples/chatlas/requirements.txt
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
python examples/chatlas/smoke.py
```

[The smoke](smoke.py) uses a real Chatlas tool registry and two stdio
servers. A stand-in for the provider checks that neither generation method
is called. No model key is needed. The script reads the bundled Glama
image, builds the draft in a temporary directory and checks each search
against the audit record for its edition. It also exercises a partial match,
two matching lines, an unterminated final line, an empty search and an
unavailable audit directory.

## Use your own two editions

From `examples/chatlas`, import [`install`](quote_line.py). Pass two absolute paths
to static, single-mount [Knolo MCP configs](../../packages/mcp/README.md).
Pin each image with `sha256` and `stateRoot`, use separate audit directories
and allow at least two hits so a second hit can be detected. The caller
owns the lifetime of a fresh, tool-free `Chat`. To try the tool without a
model, replace the two paths below and run the snippet as written.

```python
from pathlib import Path
from unittest.mock import create_autospec

from chatlas import Chat, Provider
from chatlas.types import Model
from quote_line import install

provider = create_autospec(Provider, instance=True)
with Chat(provider=provider, model=Model(name="offline")) as chat:
    install(
        chat,
        published=Path("/handbook/published/knolo-mcp.json"),
        draft=Path("/handbook/draft/knolo-mcp.json"),
    )
    (tool,) = chat.get_tools()
    result = tool.func(
        edition="published", subject="enterprise refunds", detail="within 30 days"
    )
    print(result.value)
    if result.value["status"] == "quoted":
        print(result.extra["receiptId"], result.extra["line"])
```

Chatlas keeps the two sets of MCP tools in separate namespaces. The chat
exposes only `quote_line`. A successful call returns the edition and one
line to the model. The host can inspect the receipt ID, pin, parent hit
and half-open UTF-8 byte range in `extra`. For the published enterprise
line the range is `[11, 66)`. The receipt describes the search. The example
reads the narrower range back with `knolo_get` and checks the text.

## When the tool declines

Use one rule per line, terminated with LF or CRLF. Each input phrase accepts
up to 128 ASCII letters, digits and single spaces between words. The tool
requires a single full-match hit and exactly one complete line in the
returned prefix containing both phrases as whole words. For example,
`14 days` cannot match part of `114 days`. A missing final newline may
mean the excerpt was cut short. The tool leaves that line out.

`declined` means the returned evidence did not select a unique line.
`invalid` means the edition or phrase failed input checks. On `error`,
check the local mount and audit directory. No previous quote is reused.
Read the quoted line in context before relying on it. Co-occurrence alone
cannot establish meaning or uniqueness elsewhere in the handbook.
