# griptape

A local-first [Griptape](https://docs.griptape.ai/) tool adapter that mounts, verifies, and queries a pinned Knolo V5 Knowledge Image through `knolo` (`packages/core-python`). The host owns the model; this example never calls an LLM and never reads an API key.

## What this adapter provides

`KnoloV5Tool` exposes four deterministic, read-only activities over a pinned V5 Knowledge Image:

1. `verify_image` — verifies image integrity and checks the pinned `state_root` (fails closed on mismatch or corruption).
2. `search_knowledge` — runs bounded lexical retrieval (`top_k`, `min_score`, optional `kind`) returning object IDs, scores, excerpts, and the pinned `state_root`.
3. `query_eql` — executes bounded V5 EQL queries (`FROM ... [WHERE ...] [ORDER BY ...] [LIMIT ...]`) returning `plan_root`, `result_root`, and deterministic hits.
4. `get_object` — fetches one verified object by its content-addressed `sha256-` object ID.

Verification checks the image pin and integrity. It does not decide that a claim is true.

## Run the offline smoke test

From the repository root (Python 3.11+):

```bash
PYTHONPATH=packages/core-python/src:examples/griptape python -m pytest examples/griptape/test_griptape_knolo.py -v
```

To wire `KnoloV5Tool` into a live Griptape `Agent`, install `griptape` (`pip install -r examples/griptape/requirements.txt`) and pass `KnoloV5Tool(image_path=..., expected_state_root=...)` in `Agent(tools=[...])`.

---

## License

Apache-2.0
