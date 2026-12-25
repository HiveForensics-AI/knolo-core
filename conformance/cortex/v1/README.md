# Cortex conformance v1

Three offline vectors for Knolo Cortex on a tiny V4 pack and a tiny V5 image. `find_relevant` returns selected evidence and no prose. `evidence_answer` without a model returns `INSUFFICIENT_EVIDENCE`. A changed answer body fails closed. These checks do not edit the KAR, coverage, or composition locks.

`trace-core-6.2.6.json` holds the `find_relevant` trace of the V4 pack as `@knolo/core` 6.2.6 wrote it, with the pack bytes. Core 6.2.7 sorts the fields of a V4 retrieval plan before it hashes them, so the two V4 trace roots in `expected.json` changed in that release. The older trace must still verify.

`trace-v5-kar.json` is a `prove_or_abstain` run with two rounds and a KAR reference, over the image, graph, and plan in [`examples/kar`](../../../examples/kar/README.md). The TypeScript and Python runtimes both verify it.

Verification recomputes trace roots, evidence identity, and retrieval receipts. The evidence root commits each source label. Selected evidence must come from a replayed round. Verification does not mean the answer is true.

```bash
node conformance/cortex/v1/run.mjs
```

`CORTEX_V1_ACCEPT=1` rewrites `expected.json`. Normal runs compare the locked roots, statuses, and the tamper code. The vectors do not lock evidence text.
