---
name: windows-git-symlinks
description: Handle Git symlink checkouts (core.symlinks=false) and EPERM symlink creation errors in automated test suites on Windows.
---

# Windows Git Symlinks and Test Fixtures

## Failure Symptoms

- Tests inspecting a checked-in symlink call `fs.lstatSync(path).isSymbolicLink()` and receive `false` even though POSIX CI passes.
- Reading the fixture path yields a single-line plain text file containing the relative target path (for example `../skills/example/SKILL.md`).
- Tests that create temporary symlinks via `fs.symlinkSync()` throw `EPERM: operation not permitted, symlink` on standard Windows accounts without Developer Mode or elevated privileges.

## Root Cause

Git for Windows defaults to `core.symlinks=false` when installed without symlink privileges. It checks symlink git objects (mode `120000`) out as regular files holding the target text. Separately, Windows requires either Developer Mode or administrator privilege for file symlinks created with `fs.symlinkSync`.

## Recommended Fixes

1. Check the tracked git index mode when verifying a repository symlink fixture in tests:
   - Run `git ls-files -s <path>` and verify mode `120000` plus trimmed file contents matching the expected target when `lstatSync(path).isSymbolicLink()` is `false` on Windows.
   - Do not silently skip the assertion; keep verifying that the entry is a symlink in git and points to the right relative target.
2. For temporary symlink tests created at runtime:
   - Prefer `fs.symlinkSync(target, link, 'junction')` for directory links where junction semantics match the test contract.
   - If the test strictly requires a file symlink or dangling symlink, catch `EPERM` on `process.platform === 'win32'` and report an explicit platform skip reason rather than failing unrelated CI checks.
3. For security tests that verify a loader rejects symlinks, keep the refusal assertion intact on POSIX and in elevated Windows runners, and document whether the test exercised a live symlink or a simulated fallback.

## Verification

- Run `git config --show-origin core.symlinks` to confirm the runner setting.
- Test both `core.symlinks=true` and `core.symlinks=false` behavior before merging cross-platform fixture tests.
