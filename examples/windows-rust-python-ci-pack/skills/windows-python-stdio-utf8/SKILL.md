---
name: windows-python-stdio-utf8
description: Prevent cp1252 UnicodeEncodeError crashes, interpreter mismatches, and CRLF subprocess decoding drift in Python tooling on Windows.
---

# Windows Python UTF-8 Stdio and Subprocess Handling

## Failure Symptoms

- Printing non-ASCII characters (em-dashes, arrows, box-drawing, or localized names) to piped stdout/stderr raises `UnicodeEncodeError: 'charmap' codec can't encode character`.
- `python` invokes the Microsoft Store stub or wrong global interpreter instead of the project virtualenv or pinned Python 3.11+ binary.
- `subprocess.run(..., text=True)` fails with `UnicodeDecodeError` or silently produces `\r\n` diffs when comparing output against golden UTF-8 LF fixtures.

## Root Cause

On Windows without UTF-8 mode enabled, Python configures redirected stdio streams and `text=True` subprocess pipes using the legacy ANSI code page (commonly `cp1252`), not UTF-8. Many developers also have multiple Python installs (`py`, Microsoft Store alias, conda/uv venv, embedded runtimes) on `PATH`.

## Recommended Fixes

1. Reconfigure `sys.stdout` and `sys.stderr` to UTF-8 at CLI entrypoints:
   - Call `stream.reconfigure(encoding='utf-8', errors='replace')` when available, or require `PYTHONUTF8=1` in CI environment configuration.
2. Always pass `encoding='utf-8'` explicitly to `open()`, `Path.read_text()`, `Path.write_text()`, and `subprocess.run(..., text=True)`.
3. Normalize newlines explicitly (`newline='\n'`) when writing canonical JSON, Markdown, or receipt files that are hashed across platforms.
4. Resolve and log the exact interpreter executable (`sys.executable`) during test runs rather than assuming bare `python` or `python3` matches the active environment.

## Verification

- Test CLI commands with redirected stdout containing non-ASCII Unicode text while `PYTHONUTF8` is unset.
- Compare SHA-256 hashes of generated fixture outputs across Windows and Linux to verify identical LF UTF-8 bytes.
