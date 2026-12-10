---
name: windows-posix-test-assumptions
description: Find and gate the POSIX-only assumptions that break a Node test suite on Windows.
---

# windows-posix-test-assumptions

Three assumptions fail on Windows without product bugs:

## 1. A shell path

`execSync(command, { shell: '/bin/bash' })` fails with `ENOENT`. Git for
Windows ships `bash.exe` on `PATH`, but there is no `/bin/bash`.

```js
const posixShell = process.platform === 'win32' ? 'bash' : '/bin/bash';
```

Run the whole suite on Windows only if `bash` is on `PATH`; document that
requirement, or rewrite the helper to spawn without a shell.

## 2. Permission bits

`statSync(file).mode & 0o777` is `0o666` on Windows for regular files.
Assertions such as "credentials are 0600" cannot hold. Gate them:

```js
if (process.platform !== 'win32') {
  assert.equal(statSync(file).mode & 0o777, 0o600);
}
```

Do not replace the check with "file exists": that hides the POSIX contract
on the platforms where it matters.

## 3. Signals

`process.kill(pid, 'SIGTERM')` terminates a process unconditionally on
Windows; signal handlers do not run. A graceful "exits 0 on SIGTERM"
assertion is POSIX-only:

```js
child.kill('SIGTERM');
assert.equal(await exited, process.platform === 'win32' ? null : 0);
```

Test the work that happened before the signal (for example, the last JSON
line) on every platform, and keep the exit code assertion POSIX-only.
