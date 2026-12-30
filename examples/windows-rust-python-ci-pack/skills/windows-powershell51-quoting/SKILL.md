---
name: windows-powershell51-quoting
description: Avoid silent command-line truncation, UTF-16 redirection, and syntax errors when running CLI tools from Windows PowerShell 5.1 and cmd shims.
---

# Windows PowerShell 5.1 and Shim Quoting

## Failure Symptoms

- Chaining commands with `&&` or `||` raises a parser error in Windows PowerShell 5.1.
- Redirecting JSON or Markdown with `>` or `Out-File` creates UTF-16 LE output (often with a BOM) that breaks strict UTF-8 parsers in Node.js, Python, or Rust.
- Passing multiline text, JSON payloads, or `%` tokens inline to a `.cmd` shim truncates arguments, strips double quotes, or expands `%VAR%` sequences unexpectedly.
- A native executable returns a non-zero exit code, yet a multi-statement PowerShell script reports success.

## Root Cause

Windows PowerShell 5.1 lacks bash/pwsh7 `&&` and `||` operators, defaults `>`/`Out-File` to UTF-16 LE, and converts native arguments through legacy quoting rules. When the target command is a `.cmd` batch shim, `cmd.exe` performs an extra pass that interprets `%`, `&`, `|`, `<`, `>`, and quotes.

## Recommended Fixes

1. Separate sequential commands with `;` and check `$LASTEXITCODE` explicitly after every native binary invocation:
   - Do not rely on `$?` alone to capture non-zero exit codes from external CLIs in mixed scripts.
2. Write structured inputs (JSON configs, Markdown bodies, multiline scripts) as UTF-8 files without BOM and pass file paths (`--body-file`, `--config`) or pipe via stdin instead of inline shell strings.
3. For Python one-liners on PowerShell 5.1, pipe a single-quoted here-string (`@' ... '@ | python -`) rather than passing quoted code after `-c`.
4. Avoid `>` for generated UTF-8 fixtures; let the tool write directly via `--out <path>` or write explicitly using `[System.IO.File]::WriteAllText($path, $text, [System.Text.UTF8Encoding]::new($false))`.

## Verification

- Inspect fixture files with a byte-level check to confirm UTF-8 without BOM and LF endings before hashing or committing.
- Re-run CLI smoke tests under both POSIX shells and Windows PowerShell 5.1 when documenting cross-platform commands.
