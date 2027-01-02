---
name: gha-script-injection
description: Avoid shell and PowerShell command injection from untrusted GitHub event expressions in run steps.
---

# gha-script-injection

GitHub Actions evaluates `${{ ... }}` expressions before handing the `run:`
block to bash or PowerShell. Untrusted fields from pull requests, issues,
commit messages, branch names, and comments are interpolated verbatim into the
script text:

- `github.event.issue.title`, `github.event.issue.body`
- `github.event.pull_request.title`, `github.event.pull_request.body`
- `github.event.pull_request.head.ref` (branch name)
- `github.event.comment.body`, `github.head_ref`

A PR title containing `"; id #` breaks out of quotes and executes arbitrary
commands on the runner.

## Rule

Pass untrusted context values through step `env:` variables and quote them
in the shell instead of interpolating `${{ ... }}` inside `run:`:

```yaml
steps:
  - name: Inspect PR title safely
    env:
      PR_TITLE: ${{ github.event.pull_request.title }}
    run: |
      printf '%s\n' "$PR_TITLE"
```

In PowerShell, read `$env:PR_TITLE` and avoid `Invoke-Expression`. In
JavaScript actions using `actions/github-script`, read `context.payload`
directly instead of splicing `${{ ... }}` into the inline `script:` string.
