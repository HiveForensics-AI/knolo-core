---
name: standardize-workloads
description: Compare search systems under a shared workload when group proportions differ.
---

# Standardize workloads before ranking search systems

First define a success and a denominator. Check that both runs count
empty responses and measure the same rank cutoff. Keep the original
group counts alongside the rates. If a group is missing, has zero
queries or has more hits than queries, stop and request a correction.

For a question about each run as observed, add the hits across groups
and divide by the sum of their query counts. For a question about a
future workload, choose one target distribution and apply it to both
systems. In the two-group case, if p is the target fraction of exact
prompts, the standardized rate is

```text
p * (exact hits / exact queries)
+ (1 - p) * (paraphrase hits / paraphrase queries)
```

If the production mix is unknown, label a 50/50 scenario as hypothetical.
Also check p = 0 and p = 1. A reversal between pooled and within-group
rankings is an instance of Simpson's paradox. A common mix removes one
source of imbalance, but cannot correct for harder examples *within*
a group. Collect paired judgments on identical prompts before drawing
causal conclusions or deciding on a rollout.
