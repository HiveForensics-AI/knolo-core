---
name: testset-generator-and-human-calibration
description: Generate multi-hop Ragas Testsets from real domain corpora and calibrate automated scores against human labels.
---
# Multi-Hop Synthetic Testsets & Human Score Calibration

## Operational Guidance
- Use Ragas TestsetGenerator to synthesize single-hop, multi-hop, and reasoning questions across documentation snapshots, then prune ambiguous synthetic pairs during a one-time human review pass.
- Periodically audit 30-50 low-scoring examples manually to confirm the Ragas judge aligns with domain correctness standards.
