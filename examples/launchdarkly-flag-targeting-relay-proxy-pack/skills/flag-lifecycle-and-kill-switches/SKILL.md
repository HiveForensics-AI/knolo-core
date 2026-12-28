---
name: flag-lifecycle-and-kill-switches
description: Separate permanent circuit-breaker flags from short-lived release flags and enforce automated stale-flag removal.
---
# Permanent Kill-Switches vs Temporary Release Flags & Code Reference Cleanup

## Controlling Flag Tech Debt
- Classify every flag explicitly at creation as `temporary` (release/experiment with 30-day removal ticket) or `permanent` (circuit breaker / entitlement), and run `ld-find-code-refs` in CI to detect dead references before archiving.
