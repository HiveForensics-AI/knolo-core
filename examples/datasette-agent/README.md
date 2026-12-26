# Column definitions for Datasette Agent

Both databases declare `runs.duration INTEGER`. The two values are `2` and `3000`.
Adding the integers gives `3002`. Consulting each column's data dictionary first
gives **5 seconds**. The first database counts seconds and the other counts milliseconds.

[`plugins/knolo_columns.py`](plugins/knolo_columns.py) registers a read-only
`describe_column_meaning(database, table, column)` tool with
[Datasette Agent](https://github.com/datasette/datasette-agent).
It looks up an exact field in the operator's selected Knolo image over local
MCP. SQL and unit conversion stay on the host.

## Run the example

From the repository root with Node.js, npm and Python 3.12 in a fresh environment:

```sh
npm ci
npm run build --workspace @knolo/core --workspace @knolo/mcp
python -m pip install -r examples/datasette-agent/requirements.txt
python examples/datasette-agent/smoke.py
```

After setup, the smoke runs locally without a provider, API key, web server or
network connection. It creates two SQLite files, two V5 images and a reader
policy. It loads the plugin through Datasette and uses Datasette Agent's tool
registry and dispatcher for `describe_table`, `describe_column_meaning` and
`sql_query`. The script compares the schemas and converts the results using the
returned units. No model chooses tools or performs arithmetic in this test.

Expect JSON ending with `"seconds": 5`, `"receiptsVerified": 2` and
`"modelCalled": false`. One `IMAGE_UNAVAILABLE` diagnostic on stderr is
intentional. The smoke briefly moves one image to check how a missing file is
handled.

To keep the generated files, give the smoke a **new** directory. The CLI can
then independently replay a saved query against its dictionary:

```sh
demo="$(mktemp -d)/columns"
python examples/datasette-agent/smoke.py "$demo"
node packages/cli/bin/knolo.mjs receipt verify "$demo/current.receipt.json" --pack "$demo/current.v5"
datasette serve "$demo/legacy.db" "$demo/current.db" -c "$demo/datasette.json" \
  --plugins-dir examples/datasette-agent/plugins --get /-/plugins.json
```

`--get` inspects the installed plugins and exits. You should see
`datasette-agent` and `knolo_columns.py`. The generated configuration uses
absolute paths. Rebuild the fixture if you move it.

## Interpret the result

- `defined` includes the full field name, `unit`, `definition` and `evidence`
  with `imageId`, `stateRoot`, `objectId` and the search `receiptId`.
- `unknown_column` means the field is absent from a visible table.
- `unmapped` means the field exists but the operator has no binding for it.
- `no_definition` means a scoped search found no result.
- `ambiguous` means more than one binding or more than one search hit.
  Try `legacy.runs.lag`, which has two contradictory definitions.
- `unavailable` covers denied access, missing resources, invalid configurations,
  field mismatches, truncated records and transport errors.

Only `defined` supplies a unit. The smoke checks every outcome. The
[operator guide](../../docs/integrations/datasette-agent.md) explains the
configuration, permissions and limits of the evidence.
