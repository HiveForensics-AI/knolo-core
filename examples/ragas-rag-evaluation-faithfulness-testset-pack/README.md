# Ragas RAG Evaluation Harness, Context Precision/Recall Metrics, Synthetic Testsets & CI Drift Tracking Pack

Original Apache-2.0 engineering runbook covering Ragas reference-free and reference-backed RAG metrics, evaluator LLM/embedding pinning, and retrieval vs generation failure triage.

## Included Skills
- `separating-retrieval-and-generation-metrics` - Separating Retrieval Quality from Generation Faithfulness
- `testset-generator-and-human-calibration` - Multi-Hop Synthetic Testsets & Human Score Calibration
- `runconfig-timeouts-and-ci-artifact-diffs` - RunConfig Rate-Limit Safety & Per-Row CI Regression Diffs

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 3029bb5d0480e857a6b3d49048f0bb984daf6b9c31c17287608e7f939919ce4d`)
- Verified `stateRoot`: `sha256-c47ba680e2ef3e5cfbabb6b59d94f962f26f8a3976503cdcc6d9e0d7d96ae73c`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/ragas-rag-evaluation-faithfulness-testset-pack/build.mjs
node examples/ragas-rag-evaluation-faithfulness-testset-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
