# Check support quotations in a spreadsheet

A reviewer has 30 draft answers and wants to locate the literal wording each
one cites. This local [Agent Skills](https://agentskills.io/specification)
example gives a host one batch operation. It searches a mounted Knolo image
through MCP and writes a filterable Excel workbook. No model call is required.

For example, the demo asks about enterprise refunds. A draft citing
“within 30 days” matches the fixture. A draft citing “within 90 days” finds
the same passage but needs a human review. A third query has no hits.

## Try it

Use Python 3.11 or newer. From the repository root, install the dependencies
in a virtual environment. Run the unit and local stdio tests.

```bash
cd examples/knolo-quote-audit
python -m pip install -r requirements.txt
python -m unittest -v test_audit
```

The tests include a small MCP server double. The following smoke uses the
real server and the existing [support fixture](../google_adk_python/prepare-fixture.mjs).
After the repository build, run it from the same example directory.

```bash
python smoke.py
```

The smoke uses an isolated temporary directory. It checks pin and receipt
references, reads the workbook back, and repeats the run with unavailable
audit storage. Expected counts for the healthy run are
`EXACT=1 REVIEW=1 NO_HITS=1`.

## Use a local pack

Set the absolute path of a trusted [Knolo MCP config](../../packages/mcp/README.md)
with query and read access. Put an installed `knolo-mcp` on PATH. For the
workspace build, add `--server ../../packages/mcp/bin/knolo-mcp.mjs` instead.
The adapter never downloads a server. Use trusted configs, as the server can
have a rebuild command.

```bash
export KNOLO_MCP_CONFIG="/absolute/path/to/knolo-mcp.json"
python scripts/audit.py demo.csv review.xlsx --config "$KNOLO_MCP_CONFIG"
```

To use this with a skill-aware host, make this directory available to its
local skill loader. See [SKILL.md](SKILL.md) for the workflow. An example
request is “Check the quotations in demo.csv against my local mount. Save
the workbook as review.xlsx and report only the counts.”

Use the header in [demo.csv](demo.csv). Each UTF-8 row supplies a unique
anonymous ID, a Knolo query and the literal text to locate. Batches accept 1
to 100 rows. Keep quoted punctuation and spaces as intended. The search
terms follow Knolo's matching rules. Literal comparison is case-sensitive
and performs no Unicode normalization.

## Read the results

| Review status | What the reviewer knows |
| --- | --- |
| EXACT | At least one excerpt contains the text and the same byte range was read back through knolo_get. Check context before quoting. |
| REVIEW | The search returned hits, but none of the returned excerpts contained the requested wording. Check the full source. |
| NO_HITS | There were no hits for this query. Try different terms or check the mount. |

Filter **Sources** by ID. Each candidate includes the image, object, state
root and query receipt ID. Sources keeps a row for each receipt without a
hit too. Byte positions start at zero with an exclusive end. Only the first
occurrence in each matching excerpt gets a span. The adapter requests a
search limit of eight. Mount policy, server limits and excerpt length can
further restrict coverage.

The script checks each hit against its receipt metadata and passes the same
image, object and state root into the read. A stale pin, denied read, missing
receipt metadata or failed tool call aborts the batch before workbook
creation. An existing output file is never replaced. Server-side receipts
from earlier rows may already exist.

The workbook omits queries, quotations and source text. IDs and other
metadata can still be sensitive. Queries are recorded in the local Knolo
audit directory, and retention rules apply. Keep the source CSV private
alongside the report. To verify a receipt separately use the
[receipt bundle guide](../../docs/guides/receipt-bundle.md). The workbook
does not independently verify a receipt or the truth of a claim.

## License

Apache-2.0
