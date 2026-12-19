---
name: gha-least-privilege-token
description: Lock down GITHUB_TOKEN with top-level read-only or empty permissions and grant write scopes only per job.
---

# gha-least-privilege-token

When a workflow omits a top-level `permissions:` block, it inherits the
repository or organization default, which in older repositories may grant
read-write access across contents, pull requests, packages, and checks to
every job in the file.

## Rule

Declare the minimum permissions at the workflow top level (ideally
`permissions: {}` or `contents: read`), then grant elevated scopes only on
the specific job that requires them:

```yaml
permissions: {}

jobs:
  test:
    runs-on: ubuntu-latest
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683 # v4.2.2
        with:
          persist-credentials: false
      - run: npm test

  publish-provenance:
    needs: test
    runs-on: ubuntu-latest
    permissions:
      contents: read
      id-token: write
      attestations: write
    steps:
      - run: echo "Attest release artifact"
```

Never set `permissions: write-all`. Keep OIDC `id-token: write` isolated to
signing or deployment jobs that run only after tests pass on protected refs.
