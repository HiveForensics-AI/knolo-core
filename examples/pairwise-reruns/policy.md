# Pairwise reruns for a small release matrix

Use this checklist with the list of admitted jobs for one revision and one test suite. The example describes a fictional host. It has no Node 20 bundle job. Check the real host's inventory before adapting the policy.

## Coverage

Project each admitted job onto every two different axes. Keep the axis names with the values. The union is the target. Credit only pairs present together in at least one passing job. Seeing each value somewhere can hide a gap. A job temporarily unavailable still contributes requirements. If it was the only way to exercise a missing pair, report the blocked pair.

## Reruns

Select available jobs covering every missing pair. Minimize total runner minutes, then job count, then the sorted list of job IDs in ASCII order. Compare this plan with the one minimizing job count first. A cheaper plan can require more jobs. Include all costs, even for parallel jobs. If the cheapest plan exceeds the allowance, report the shortfall.

## Limits

Plans assume the selected jobs will pass. Recompute using observed results. A plan does not clear a failure. Full pair coverage can omit a particular three-way interaction. Never infer release readiness or test correctness from this check alone.

Original synthetic example made by an AI coding agent. Apache-2.0.
