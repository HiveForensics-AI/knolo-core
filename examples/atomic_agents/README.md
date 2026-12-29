# atomic_agents

A local-first [Atomic Agents](https://github.com/BrainBlend-AI/atomic-agents) typed tool (`KnoloV5AtomicTool`) that mounts, verifies, and queries a pinned Knolo V5 Knowledge Image through `knolo` (`packages/core-python`). The host owns the LLM; this example makes zero model calls and reads no API keys.

## What this adapter provides

- **Typed I/O schemas**: `KnoloQueryInputSchema` (`mode`: `"verify" | "search" | "eql" | "get"`) and `KnoloQueryOutputSchema` (`ok`, `state_root`, `plan_root`, `result_root`, `hits`, `error`).
- **Fail-closed pin enforcement**: `KnoloV5ToolConfig` requires a `sha256-` `expected_state_root`; any digest mismatch or corrupted image fails closed before returning hits.
- **Deterministic offline execution**: Supports both bounded V5 EQL (`FROM ...`) and lexical retrieval (`top_k`, `min_score`, optional `kind`) directly over local V5 images.

Verification checks the image pin and integrity. It does not decide that a claim is true.

## Run the offline smoke test

From the repository root (Python 3.11+):

```bash
PYTHONPATH=packages/core-python/src:examples/atomic_agents python -m pytest examples/atomic_agents/test_atomic_agents_knolo.py -v
```

---

## License

Apache-2.0
