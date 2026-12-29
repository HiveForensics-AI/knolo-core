# Check notebook evidence on rerun

Use `%knolo` in a trusted local IPython or Jupyter kernel when an analysis depends on search results from a pinned image. A reviewer can rerun a cell and detect a change in the evidence before using it in a calculation. The extension runs the local service in a short-lived Node process. No hosted model, notebook server or API key is required for the smoke test.

## Run the notebook test

From the repository root with Node 22.13+ and Python 3.12 in a fresh virtual environment, run

```sh
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
python -m pip install -r examples/jupyter/requirements.txt
python examples/jupyter/smoke.py
```

The smoke builds the [two-chunk fixture](../google_adk_python/prepare-fixture.mjs) in a temporary directory. It runs [the notebook](./evidence.ipynb) in a real Python kernel and checks the rendered output, literal input, new receipt IDs, empty results, changed queries, shorter excerpts, a broken image pin and unloading. It never saves executed cells.

## Use the magic

For interactive use, set `KNOLO_MCP_CONFIG` to an absolute path in the kernel environment. For the notebook as written, use the path printed by `node examples/google_adk_python/prepare-fixture.mjs`. Open the notebook with its directory as the working directory so the extension is importable. Run these lines in separate cells.

```ipython
%load_ext knolo_magic
evidence = %knolo enterprise refunds
evidence
```

Inspect `evidence.hits` for the image, object, byte span, excerpt and receipt ID. The per-image records in `evidence.receipts` include the match mode even for a search with no hits. Quotes are preserved. IPython variable expansion is disabled, so dollar signs and braces stay in the query.

After review, copy the printed pin literally into a downstream cell as shown in the notebook. A fresh `%knolo --expect <pin> <query>` raises a usage error on drift. Stop the analysis on failure. IPython keeps older variables after a failed assignment, so restart the kernel and run all cells in order before relying on a result. Use `%unload_ext knolo_magic` to remove the magic.

## What the check covers

The [MCP package](../../packages/mcp/README.md) loads the configured identity, policies and image pins. The bridge calls its local search service directly, without starting a transport or invoking rebuild hooks. It replays each new audit receipt through `verifyReceipt` before returning any excerpts.

The example hashes the trimmed query, ordered receipt summaries and ordered hits, including roots, match modes and byte ranges. It leaves out fresh receipt IDs. The pin is specific to this example and result format. It cannot establish source freshness, truth or authorship. A library update may require reviewing a new pin.

Use trusted local configs and small mounts. Each call loads the mounts again, waits up to 30 seconds and can write audit records even when the expected pin differs. Keep the audit directory private. Notebook history and output can contain queries and excerpts. Clear outputs and inspect the notebook before sharing.
