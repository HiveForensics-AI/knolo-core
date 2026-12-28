# Datasette Agent

[Try the two-database example](../../examples/datasette-agent/README.md) to
see why the same column name and SQL type can require two different units.
The plugin adds `describe_column_meaning` to Datasette Agent. The agent can
consult a local data dictionary before comparing query results.

## Connect a dictionary

1. Install the example's Python dependencies in the Datasette environment.
   Copy [the plugin](../../examples/datasette-agent/plugins/knolo_columns.py)
   into the directory passed to `datasette --plugins-dir`.
2. Store one JSON object per `chunk` in a V5 image. Give each field a distinct
   searchable tag within its image. Use 3–63 lowercase ASCII letters and
   digits starting with a letter. Keep `unit` and `definition` nonempty and
   at most 1,024 characters each.
3. [Mount the image](../guides/pack-share-mount.md) with its SHA-256 digest,
   state root and a policy allowing the configured reader to query and read
   these chunks. Use an audit directory the process can write to. Leave
   `maxHits` at its default or set it to at least 2. Size `maxExcerptBytes`
   for a whole JSON record.
4. In the top-level Datasette configuration, bind the exact database, table
   and column to an image and a tag. Supply operator-owned absolute paths to
   the local MCP JSON configuration and the Knolo MCP JavaScript entrypoint.
   `node` must be on the process PATH.

For example, the `current-dictionary` mount contains this chunk:

```json
{
  "tag": "runduration",
  "database": "current",
  "table": "runs",
  "column": "duration",
  "unit": "ms",
  "definition": "Elapsed run time in milliseconds."
}
```

The corresponding fragment of `datasette.json` is:

```json
{
  "plugins": {
    "knolo-columns": {
      "config": "/srv/columns/knolo-mcp.json",
      "entrypoint": "/srv/knolo-core/packages/mcp/bin/knolo-mcp.mjs",
      "columns": [
        {
          "database": "current",
          "table": "runs",
          "column": "duration",
          "imageId": "current-dictionary",
          "tag": "runduration"
        }
      ]
    }
  }
}
```

## What crosses the boundary

The hook checks `view-table` for the requesting actor and checks the live
schema. A mapped field starts a local stdio process for one lookup with a
20-second timeout. The query contains the configured tag, image ID and a
two-hit limit. A second hit stops the lookup. A single hit is read with
`knolo_get` at the same state root and object ID. The record must name
the requested field and tag, even if another dictionary uses the same tag.

The tool sends no SQL or row values to Knolo. All callers share the configured
Knolo principal, so only bind definitions suitable for **every** actor who
can view the table. Treat definitions as data. They may enter model context
when used with a provider. The plugin does not restrict other agent tools.
Manage table access, SQL permissions, the local configuration, and audit
retention separately.

The example [exports and replays](../guides/receipt-bundle.md) the two
**search** receipts. Replay checks what the lookup returned from a pinned
image. It cannot certify the dictionary author's units, the underlying rows,
a later calculation or a model's answer.
