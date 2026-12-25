---
name: gha-pr-target-script-injection
description: Blocking untrusted fork code execution and shell injection via PullRequestTargetGuard and env-var indirection.
---

# GitHub Actions PullRequestTargetGuard & Expression Injection Prevention

## Preventing Fork Privilege Escalation
- Apply PullRequestTargetGuard: never check out and execute untrusted fork head code (`ref: ${{ github.event.pull_request.head.sha }}`) inside a `pull_request_target` workflow that has write tokens or repository secrets.
- Never interpolate untrusted contexts (`github.event.issue.title`, `pull_request.body`, `head_ref`) directly inside `run:` shell commands; bind them via job `env:` variables and quote `"$VAR"` in shell.
