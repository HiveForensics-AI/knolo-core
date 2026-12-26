---
name: circleci-test-splitting-and-parallelism
description: Cut CI build times linearly in CircleCI using parallelism, circleci tests split --split-by=timings, and JUnit XML timing reports.
---
# CircleCI Timing-Based Test Splitting

## Parallel Test Speed
- Pair `parallelism: 4` (or higher) with `circleci tests glob "test/**/*.spec.ts" | circleci tests split --split-by=timings` in `circleci` so slow suites balance evenly across containers rather than straggling on one node.
- Always emit JUnit XML files and upload them via `store_test_results` (even `when: always`) so CircleCI continuously updates historical per-file timing data.
- Use `circleci tests run` with `--command` to enable built-in rerun-only-failed-tests workflows for fast triage.
