---
name: windows-line-endings
description: Keep byte-hashed fixtures stable when Git checks out with core.autocrlf=true on Windows.
---

# windows-line-endings

A Windows contributor with the Git for Windows default `core.autocrlf=true`
gets CRLF in the working tree. Any test that hashes a checked-in file or
matches `\n` in a checked-in document then fails before product code runs.

## Rule

Declare the policy at the repository root once:

```gitattributes
* text=auto eol=lf

*.knolo binary
*.v5 binary
```

`eol=lf` overrides `core.autocrlf`; `binary` keeps deterministic artifacts
out of normalization and diffs.

## Check

```bash
git ls-files --eol | grep -c "i/crlf"   # committed blobs must stay 0
node -e "process.exit(require('fs').readFileSync('spec/frozen.md').includes(13) ? 1 : 0)"
```

## Failure signature

A frozen SHA-256 assertion fails on Windows only, and the actual digest
changes when the file is rewritten with LF. Confirm by normalizing a copy:

```bash
node -e "const fs=require('fs');const b=fs.readFileSync('spec/frozen.md');require('fs').writeFileSync('copy.md',b.toString('utf8').replace(/\r\n/g,'\n'))"
```

If the normalized copy matches the expected digest, the checkout encoding is
the defect, not the fixture. Fix the checkout with `.gitattributes`; do not
loosen the assertion.
