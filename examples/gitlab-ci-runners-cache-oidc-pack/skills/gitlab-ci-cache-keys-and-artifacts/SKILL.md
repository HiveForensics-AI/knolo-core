---
name: gitlab-ci-cache-keys-and-artifacts
description: Speed up GitLab CI pipelines without cache poisoning by keying caches on lockfiles, separating pull-only jobs, and setting expire_in on artifacts.
---
# Cache Integrity & DAG Pipeline Speed

## Build Performance
- Key dependency caches on lockfile hashes (`cache: { key: { files: [package-lock.json] }, policy: pull }`) and allow only a single dedicated dependency/build job to use `policy: pull-push`, preventing race corruption and redundant S3 uploads.
- Always set `artifacts: { expire_in: 7 days }` and keep artifact paths narrow (only compiled outputs/test reports, never `node_modules`) to control runner transfer time and storage bills.
- Use `needs:` DAG edges and `workflow:rules` (cancelling duplicate branch pipelines when an MR pipeline runs via `interruptible: true`) to cut CI wall-clock time.
