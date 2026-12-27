# aisuite · one checked quote per tool call

Run this example from a Knolo checkout with Python 3.12 and Node.js 24.
The smoke uses the real aisuite dispatcher and a local MCP child over stdio.
It needs no provider, API key, model or existing image. From the repository root:

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
python3 -m venv .venv
.venv/bin/python -m pip install -r examples/aisuite/requirements.txt
.venv/bin/python examples/aisuite/smoke.py
```

After installation and compilation the last command runs locally. Expect
six passing tests and one JSON quote. The smoke builds the existing
[synthetic support fixture](../google_adk_python/prepare-fixture.mjs)
in a temporary directory, including an isolated audit log. It edits only
these disposable copies. The test closes the MCP client, re-exports the
receipt and compares the citation. A modified query must fail citation.
The tests also cover a six-byte limit, a default 1,600-byte excerpt that
omits both terms, substrings inside words, a noncontiguous phrase, and
leading or internal U+FEFF in the query.

See the [aisuite integration guide](../../docs/integrations/aisuite.md) for reuse.
