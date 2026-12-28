---
name: signed-pipelines-and-queue-isolation
description: Sign uploaded Buildkite pipeline steps with HMAC/JWKS and isolate release deploy queues from PR test queues.
---
# Buildkite Cryptographic Step Signing & Trusted vs Untrusted Agent Queues

## Zero-Trust CI Execution
- Separate `buildkite` agent queues strictly into `pr-untrusted` (no production IAM roles or signing keys) and `deploy-protected` (branch-filtered to `main` / signed tags only).
- Enable agent-side cryptographic job verification (`verification-jwks-file` + `signing-jwks-file`) so agents refuse to execute modified commands or unverified environment injections.
