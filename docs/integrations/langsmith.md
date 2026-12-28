# LangSmith local evaluation

A new image can fix one question and lose another. An average can hide both
changes. The [runnable example](../../examples/langsmith/README.md) pairs
results by LangSmith example ID, even when the second experiment runs in reverse
order. It reports losses separately from gains.

## Check two local images

1. Follow the example's setup. Make a dedicated [MCP config](../../packages/mcp/README.md)
   with two file-backed mounts called `before` and `after`. Use absolute paths for
   images, policies and a new audit directory. Set both `sha256` and `stateRoot`
   on each mount from trusted pins. Allow the configured agent to query both.
2. Save a small JSON array as `cases.json`. Each case has a unique, stable string
   ID, one query and the exact expected top excerpt. Use `null` when no hit is
   expected. Choose labels independently of the candidate image.

```json
[
  {
    "id": "loan-1",
    "query": "projector",
    "excerpt": "Return the projector to shelf 12."
  },
  { "id": "other", "query": "telescope", "excerpt": null }
]
```

3. Run from the checkout root.

```sh
python examples/langsmith/smoke.py --config knolo-mcp.json --cases cases.json --gate
```

An exit code of 0 means no previously correct case regressed. A case that fails
on both sides still needs attention. Exit 1 means at least one lost match.
Exit 2 means the comparison could not finish. Without `--gate` a complete
comparison exits 0 and still lists the losses.

## What is checked

The Python SDK uses [`aevaluate`](https://reference.langchain.com/python/langsmith/evaluation/_arunner/aevaluate)
with in-memory examples, `upload_runs=False` and `disable_evaluator_tracing=True`.
The client uses a local endpoint and no running LangSmith service is needed.
Each target calls `knolo_search` over stdio with one image ID and limit 1.
A successful empty search has a receipt. A tool error stops the comparison.

After disconnect, [the bridge](../../examples/langsmith/bridge.mjs) exports each
[redacted receipt](../guides/receipt-bundle.md) in memory and replays it against
the requested pin. It checks the query, mount, limit and scored text against the
returned byte span. Keep enough audit history for both runs. Missing receipts,
reused receipt IDs or missing evaluation rows invalidate the comparison.

This checks recorded retrieval and exact text agreement. It cannot judge
factual accuracy or the quality of a paraphrase. Keep the original audit
directory private. It contains the queries and caller information. The
console also prints local queries and receipt IDs.
