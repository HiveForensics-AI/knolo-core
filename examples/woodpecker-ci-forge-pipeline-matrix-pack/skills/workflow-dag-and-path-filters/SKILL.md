---
name: workflow-dag-and-path-filters
description: Split monorepo Woodpecker CI pipelines under .woodpecker/ with explicit path filters and depends_on graphs.
---
# Monorepo Workflow Splitting & Path-Filtered DAG Execution

## Operational Guidance
- Split independent build, lint, and integration pipelines into separate files under .woodpecker/ with when.path filters so docs-only commits skip heavy container compilation stages.
- Express step concurrency cleanly via depends_on rather than serializing unrelated unit tests, and set explicit clone.depth=1 unless semantic versioning requires full tag history.
