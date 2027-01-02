---
name: gha-pin-actions-by-sha
description: Pin third-party GitHub Actions to full 40-character commit SHAs and disable persisted checkout credentials.
---

# gha-pin-actions-by-sha

Tag references such as `actions/checkout@v4` or branch references such as
`@main` are mutable pointers. If an upstream maintainer account or repository
is compromised, a tag can be moved to malicious commits without changing the
workflow file.

## Rule

Pin every third-party action to a full 40-character commit SHA and keep the
release version as a trailing comment for human review and Dependabot updates:

```yaml
steps:
  - uses: actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683 # v4.2.2
    with:
      persist-credentials: false
```

Set `persist-credentials: false` on `actions/checkout` whenever later steps
do not need `git push`. By default, checkout writes the workflow token into
`.git/config`, making it readable by any build script or post-install hook
that runs in the workspace.

## Exceptions and maintenance

- Local composite actions in the same repository (`./.github/actions/...`)
  share the commit of the workflow itself and do not need an external SHA.
- Configure Dependabot (`package-ecosystem: github-actions`) so pinned SHAs
  receive automated update pull requests.
