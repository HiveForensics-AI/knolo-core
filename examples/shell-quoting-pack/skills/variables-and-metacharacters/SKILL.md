---
name: variables-and-metacharacters
description: Safe expansion of shell variables in arguments, including "$@" vs "$*", command substitution, and why untrusted values must not be concatenated into an eval'd shell string.
---

# Variables and Metacharacters

## Scope

POSIX `sh` and `bash` variable expansion and argument assembly. The rules
assume the shell itself parses a command line; see
`argv-arrays-over-shell-strings` for the preferred argument-passing path.

## Rule

An unquoted variable expansion undergoes word splitting on `IFS` and then glob
expansion. A quoted expansion `"$var"` keeps the value as one argument,
including spaces and glob characters. Metacharacters that appear inside a
variable value are not re-parsed for quoting once the expansion is quoted;
splitting and expansion are the two behaviors that quoting prevents.

## Checklist

1. Use `"$var"` (double quotes around the expansion) whenever the variable
   may hold spaces, empty values, or glob characters.
2. Use `"$@"` to preserve each positional parameter as a separate argument.
   `"$*"` joins all parameters into one argument with the first `IFS`
   character, and unquoted `$@` / `$*` split and glob the same as any other
   variable.
3. Command substitution `"$(command)"` is one argument when quoted; the
   captured output cannot inject extra shell operators.
4. Never pass untrusted text to `eval`, `sh -c`, or an equivalent string
   evaluator. If a dynamic command must run, build an argv array instead of
   concatenating a shell string, and treat every value as data.
5. Keep `$`, backtick, `\`, and `"` escaped inside double quotes only when
   they must remain literal; inside single quotes no expansion occurs at all.

## Examples

Positive example — preserve per-argument values:

```sh
run_command --name "$name" -- "$@"
```

Positive example — capture output as one argument:

```sh
stamp="$(date +%Y%m%d)"
archive --tag "$stamp" files/
```

Negative example — unquoted expansion splits a filename containing spaces and
expands any `*` in the value:

```sh
# Wrong: splitting and glob expansion apply to the variable value.
cp -- $filename archive/
```

Negative example — concatenating untrusted input into `eval` lets the value
change the command structure:

```sh
# Wrong: the value is parsed as shell syntax.
eval "grep -- $user_pattern report.txt"
```

## Dialect notes

- In bash, array expansion `"${arr[@]}"` preserves elements as separate
  arguments; `${arr[*]}` joins them like `$*`.
- Dash and POSIX shells support `"$@"` and `"$*"` identically; bash arrays are
  a bash extension.
- In double quotes, `\` retains its special meaning only before `$`, `` ` ``,
  `"`, `\`, or newline; elsewhere it stays literal.
