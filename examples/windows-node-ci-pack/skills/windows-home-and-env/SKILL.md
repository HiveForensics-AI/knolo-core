---
name: windows-home-and-env
description: Redirect the home directory reliably in Node tests on Windows.
---

# windows-home-and-env

`os.homedir()` reads `USERPROFILE` on Windows, not `HOME`. A test that
passes `HOME=<temp>` still touches the real profile if the product calls
`os.homedir()`.

## Symptom

A test suite that passes on Linux writes `C:\Users\<real>\.tool\config.json`
on Windows, and later tests see state from earlier runs ("keeps an existing
config" fires on a clean machine). Deleting the real directory only hides
the leak until the next run.

## Rule

Decide who resolves the home directory:

- If the product reads `env.HOME` explicitly, tests only need `HOME`.
- If the product calls `os.homedir()`, mirror the temp home on Windows:

```js
const childEnv =
  process.platform === 'win32' && env.HOME
    ? { ...env, USERPROFILE: env.HOME }
    : env;
```

Do the same for `APPDATA`/`LOCALAPPDATA` when the product uses them.
Prefer `os.homedir()`-free resolution in new code so one variable controls
the location on every platform.

## Verify

After the suite, assert the real profile is untouched:

```js
assert.equal(existsSync(path.join(os.homedir(), '.tool')), false);
```

Add that assertion where the suite sets a temporary home; it turns a silent
leak into a failing test on the next run.
