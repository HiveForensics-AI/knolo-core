---
name: spaces-and-glob-chars
description: When an argument containing spaces, glob characters, or shell metacharacters must be quoted to prevent word splitting, glob expansion, and redirection parsing.
---

# Spaces and Glob Characters

## Scope

POSIX `sh` and `bash` argument assembly. Glob (pathname expansion) and word
splitting are shell behaviors; a program receives only the resulting argv
elements, so quoting decisions happen before the program runs.

## Rule

An unquoted argument that contains spaces, tabs, or newlines is split on the
current `IFS` into separate arguments. An unquoted argument that contains glob
characters is expanded against filenames in the working directory. Shell
metacharacters are parsed by the shell before expansion, so an unquoted
redirection or pipeline character changes the command structure itself.

Quote every argument that may contain any of:

- whitespace: space, tab, newline
- glob characters: `*`, `?`, `[`, `]`, `!` (negation in brackets)
- metacharacters: `&`, `;`, `|`, `(`, `)`, `<`, `>`, `#`, `~`, `$`, `` ` ``
- quotes and backslashes: `"`, `'`, `\`

## Checklist

1. Quote literal filenames and search terms, even when they look ordinary.
2. Use `--` before positional arguments so that a value beginning with `-`
   cannot be parsed as a flag.
3. If a glob must be passed literally to a program (for example a pattern the
   program itself matches), quote it so the shell does not expand it first.
4. If expansion is intentionally wanted, leave the pattern unquoted and make
   sure the working directory and matched filenames are known and controlled.

## Examples

Positive example — filename with spaces passed as one argument:

```sh
cp -- 'report final draft.pdf' archive/
```

Positive example — a pattern handed to the program's own matcher:

```sh
grep -- 'error-*.log' /var/log/app/
```

Negative example — unquoted filename with spaces splits into three arguments,
and `*` would expand against local filenames:

```sh
# Wrong: word splitting and glob expansion happen before the program runs.
cp -- report final draft.pdf archive/
```

## Dialect notes

- In bash, brace expansion `{a,b}` happens before word splitting and is not
  affected by quotes in the same way; quote individual resulting elements if
  they contain spaces.
- In zsh, glob behavior differs (for example `=command` expansion, extended
  globbing `#`, `~`, `^`); review zsh-specific rules before quoting for zsh.
- Newline inside an unquoted string is a separator the same as a space; keep
  multiline arguments quoted or built as an argv array.
