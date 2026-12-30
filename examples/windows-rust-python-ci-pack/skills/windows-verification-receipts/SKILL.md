---
name: windows-verification-receipts
description: Produce deterministic, offline-verifiable build and receipt artifacts on Windows while handling file locking, temp cleanup, and line endings.
---

# Deterministic Verification Receipts on Windows

## Failure Symptoms

- Cleanup code calling `rmSync(tempDir, { recursive: true })` throws `EBUSY` or `EPERM` when a child process still holds an open handle or antivirus briefly scans a newly built file.
- Rebuilding the same Knowledge Image yields a different SHA-256 digest on Windows versus Linux even though git diffs show no visible content changes.
- Offline receipt verification passes locally but fails in CI because a generated file referenced a host-specific absolute path or unredacted caller identity.

## Root Cause

Windows enforces mandatory file locks on open descriptors and mapped files, so terminating a child process asynchronously can race with directory deletion. Line-ending conversion (`core.autocrlf=true`) changes raw file bytes before content hashing, producing a valid but mismatched digest.

## Recommended Fixes

1. Force LF line endings for pack sources, JSON fixtures, and scripts via `.gitattributes` (`*.md text eol=lf`, `*.json text eol=lf`, `*.mjs text eol=lf`).
2. Wait for spawned stdio MCP/CLI child processes to exit (`close` event) before deleting temporary audit directories, and use `rmSync(dir, { recursive: true, force: true, maxRetries: 3 })` in test teardown.
3. Export public receipts with `--redact` so caller identity stays out of committed verification artifacts, and never set `--allow-private` for public packs.
4. Commit a negative tamper check alongside the valid verification output: mutate one byte or field in a copy of the receipt bundle inside a temp directory and assert `knolo receipt verify` exits non-zero.

## Verification

- Confirm `knolo verify` reports `verified: true` with the pinned `stateRoot` and raw SHA-256.
- Confirm `knolo receipt verify` accepts the committed redacted receipt bundle and rejects the tampered copy.
- Confirm `knolo receipt cite` emits `knolo-verified-answer-v1` referencing the exact same bundle digest and pack pin.
