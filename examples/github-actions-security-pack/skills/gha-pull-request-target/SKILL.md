---
name: gha-pull-request-target
description: Prevent arbitrary code execution with base secrets when handling fork pull requests in pull_request_target workflows.
---

# gha-pull-request-target

`pull_request_target` runs in the context of the base repository, not the
contributor's fork. Unlike `pull_request`, it receives repository secrets and
can hold write permissions on the base repository even for first-time external
contributors.

## Rule

Never check out and execute untrusted pull request head code inside a
`pull_request_target` workflow. The following pattern is vulnerable because
`npm test`, `make`, or local scripts execute attacker-controlled files with
base-repository privileges:

```yaml
# Unsafe: runs untrusted fork code with pull_request_target privileges
on: pull_request_target
steps:
  - uses: actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683 # v4.2.2
    with:
      ref: ${{ github.event.pull_request.head.sha }}
  - run: npm test
```

Instead, split untrusted execution from privileged actions:

1. Run builds, linters, and tests on `on: pull_request` with read-only
   permissions and no secrets, uploading only structured data (such as a JSON
   summary or coverage report) as an artifact.
2. Run a separate `on: workflow_run` workflow that downloads the artifact as
   plain data, validates its schema, and posts the PR comment or label without
   executing any file from the fork.
