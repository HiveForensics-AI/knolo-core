---
name: argv-arrays-over-shell-strings
description: Prefer argv arrays / direct exec (shell: false) over concatenated shell strings when a program spawns a subprocess, and reserve shell strings for cases where a shell is genuinely required.
---

# argv Arrays Over Shell Strings

## Scope

Spawning subprocesses from code (Node.js, Python, Rust, shell scripts). This
skill is about argument construction, not about shell scripting style.

## Rule

When the launching runtime can call the executable directly with an argv
array, do so. Each array element becomes one argv element: no shell parsing,
no word splitting, no glob expansion, no metacharacter interpretation. A shell
string is only required when the command genuinely needs shell features —
pipes, redirection, globs, loops, or variable expansion.

## Checklist

1. Prefer direct exec with an argv array:
   - Node.js: `spawn(executable, [arg1, arg2], { shell: false })` or
     `execFile`; keep `shell: true` only when a shell feature is needed.
   - Python: `subprocess.run([executable, arg1, arg2])`; avoid `shell=True`
     with values from untrusted input.
   - Rust: `Command::new(executable).arg(arg1).arg(arg2)`.
   - Shell scripts: build a positional array and expand `"${arr[@]}"`.
2. When a shell string is unavoidable, quote every assembled argument with
   the rules in `single-quote-escaping`, `spaces-and-glob-chars`, and
   `variables-and-metacharacters`.
3. Do not mix the two: do not pass an argv array element that itself contains
   a hand-quoted shell string expecting the shell to strip the quotes.
4. Treat every externally supplied value as data. Do not append it to a
   command template that an evaluator will parse as syntax.

## Examples

Positive example — Node.js argv array, direct exec:

```js
const child = spawn('git', ['status', '--short', path], { shell: false });
```

Positive example — Python argv list:

```python
subprocess.run(["grep", "--", pattern, path], check=True)
```

Positive example — shell array preserved as separate arguments:

```sh
cmd=(git log --oneline -- "$path")
"${cmd[@]}"
```

Negative example — concatenating a value into a shell string lets spaces and
metacharacters in the value change the command:

```js
// Wrong: the value is parsed by the shell instead of passed as data.
spawn(`git commit -m ${message}`, { shell: true });
```

## Dialect notes

- `shell: true` in Node.js uses `/bin/sh` on POSIX systems; bash-specific
  syntax in that string is not portable.
- Windows spawn behavior differs for `.cmd` / `.bat` files, which require a
  shell; keep that distinction explicit and do not generalize POSIX quoting to
  batch files.
- An argv array removes the need for quote stripping entirely; the safest
  quoting rule for a data value is to never place it inside a shell string.
