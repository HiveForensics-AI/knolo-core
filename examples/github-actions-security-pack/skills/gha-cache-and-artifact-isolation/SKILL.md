---
name: gha-cache-and-artifact-isolation
description: Prevent cache poisoning across branches and treat downloaded workflow artifacts as untrusted data.
---

# gha-cache-and-artifact-isolation

GitHub Actions caches are scoped by branch, but default-branch caches are
readable by pull requests, and broad `restore-keys` prefixes can match
unexpected entries if keys do not bind the exact lockfile hash and runner OS.
Similarly, artifacts uploaded by an untrusted `pull_request` workflow can
contain crafted paths or payloads if consumed blindly by a privileged
`workflow_run` job.

## Rule

1. **Bind cache keys to the OS, toolchain, and lockfile digest:**

```yaml
- uses: actions/cache@5a3ec84eff668545956fd18022155c47e93e2684 # v4.2.3
  with:
    path: ~/.npm
    key: npm-${{ runner.os }}-node24-${{ hashFiles('**/package-lock.json') }}
```

Omit broad `restore-keys` on release or signing jobs so a release build
never reuses a stale or partial dependency cache.

2. **Treat downloaded `workflow_run` artifacts as untrusted input:**
   - Extract artifacts into a dedicated temporary directory outside the
     checked-out repository.
   - Verify expected filenames and parse structured fields (such as a PR
     number integer or JSON report) rather than sourcing shell scripts or
     passing raw file contents to `GITHUB_ENV`.
   - Never write credentials or tokens into cached directories or uploaded
     artifacts.
