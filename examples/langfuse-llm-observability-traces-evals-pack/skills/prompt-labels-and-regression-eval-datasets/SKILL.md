---
name: prompt-labels-and-regression-eval-datasets
description: Pin production LLM prompts via immutable Langfuse labels and gate releases with dataset eval runs.
---
# Immutable Prompt Labels & Dataset Regression Gating

## Operational Guidance
- Fetch prompts in production by explicit label (production) with client-side cache TTL and an in-code fallback prompt so a transient Langfuse outage never breaks live inference.
- Curate failed production traces into versioned Langfuse Datasets and run LLM-as-a-judge or deterministic assertion experiments in CI before promoting a new prompt version.
