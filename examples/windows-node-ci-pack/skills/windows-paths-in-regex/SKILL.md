---
name: windows-paths-in-regex
description: Escape Windows paths before regex assertions and keep tar away from drive letters.
---

# windows-paths-in-regex

## RegExp

A Windows path interpolated into `new RegExp` is not literal: `\U` and `\A`
are identity escapes, `\b` is a word boundary, and `\h` matches horizontal
whitespace. A check for `C:\Users\...` silently fails.

Escape first:

```js
const escapeRegExp = (value) =>
  String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
assert.match(output, new RegExp(escapeRegExp(configPath)));
```

For a literal, `output.includes(configPath)` is simpler and has no escaping
trap.

## GNU tar

`tar -tzf C:\Users\...\pkg.tgz` fails with
`tar (child): Cannot connect to C: resolve failed`: GNU tar reads the drive
letter as a remote host. Use the basename with `cwd` set to the directory:

```js
run(`tar -tzf ${quote(path.basename(tarball))}`, { cwd: dir });
```

`--force-local` also works with GNU tar, but the basename form also works
with bsdtar, which ships on Windows.

## Path joins in expectations

`path.resolve('/tmp/a')` is `C:\tmp\a` on Windows. Build expected values
with `path.resolve` instead of hard-coding POSIX separators in assertions
about resolved paths.
