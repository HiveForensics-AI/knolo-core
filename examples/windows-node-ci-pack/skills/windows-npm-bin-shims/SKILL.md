---
name: windows-npm-bin-shims
description: Resolve and run npm-installed command shims (.cmd) from Node on Windows.
---

# windows-npm-bin-shims

`npm install -g` on Windows writes three shims: `tool`, `tool.cmd`, and
`tool.ps1`. Node cannot spawn the extensionless POSIX shim or the `.cmd`
shim directly:

- `spawn('tool')` fails with `ENOENT`.
- `spawn('tool.cmd')` fails with `EINVAL` unless a shell is used.

## Rule

When looking a tool up on `PATH`, try the `PATHEXT` names before the bare
name:

```js
const extensions = (process.env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';');
const names = extensions.map((ext) => `${tool}${ext}`).concat(tool);
```

Run a resolved `.cmd`/`.bat` through `cmd.exe` and quote arguments, because
config paths may contain spaces:

```js
const line = [file, ...args]
  .map((value) => (/[\s"&|<>^]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value))
  .join(' ');
spawn(process.env.ComSpec || 'C:\\Windows\\System32\\cmd.exe', ['/d', '/s', '/c', line]);
```

`fs.access(path, X_OK)` is not an executable check on Windows: it succeeds
for any existing file. Use `stat().isFile()` instead of trusting `X_OK`.

## Test it

Write both shims in the fixture directory: the POSIX script for Unix and a
`.cmd` wrapper for Windows that forwards to the same script:

```bat
@echo off
"C:\Program Files\Git\bin\bash.exe" "%~dp0tool" %*
```

Keep the tests' `PATH` isolated; embed an absolute interpreter path in the
wrapper so it does not depend on `PATH`.
