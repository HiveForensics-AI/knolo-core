---
name: single-quote-escaping
description: How to embed a single quote inside a single-quoted shell argument in POSIX sh and bash, and when double quotes are the safer choice.
---

# Single Quote Escaping

## Scope

Rules apply to POSIX `sh` and `bash` (and dash, ksh, ash). They do not cover
zsh history expansion or cmd.exe / PowerShell quoting, which differ and are
called out separately below.

## Rule

Single quotes preserve every character literally, except that a single quote
`'` cannot appear inside a single-quoted string at all. To include one literal
single quote, close the single-quoted segment, add an escaped or double-quoted
quote, then reopen the single-quoted segment.

The portable POSIX form is the `'\''` sequence:

1. Close the opening single quote.
2. Write `\'` (an escaped single quote outside any quotes) or `"'"` (a
   double-quoted single quote).
3. Reopen the single quote for the remaining text.

The whole thing still forms one single argument; the shell performs no word
splitting on the assembled result.

## Checklist

1. If the argument contains no single quote, wrap it in single quotes to freeze
   spaces, glob characters, and metacharacters.
2. If the argument contains one or more single quotes, build the argument as
   alternating single-quoted segments and `\'` bridges. Do not try to put a
   backslash inside single quotes expecting it to escape the quote.
3. If the argument also needs variable expansion, command substitution, or
   escaped backslashes, prefer double quotes and escape only the characters
   that are special inside double quotes: `$`, backtick, `\`, and `"`.
4. Prefer an argv array (see `argv-arrays-over-shell-strings`) whenever the
   argument is assembled from untrusted or variable text; quoting rules only
   matter once a shell string is unavoidable.

## Examples

Positive example — a literal apostrophe in a filename argument, POSIX sh /
bash:

```sh
mv -- 'O'"'"Neil_notes.txt' 'notes.txt'
```

The argument `O'Neil_notes.txt` reaches `mv` as one argv element.

Positive example — double quotes when a variable must expand:

```sh
grep -- "$pattern" report.txt
```

Negative example — a backslash does not escape a quote inside single quotes;
the shell sees an unterminated quote:

```sh
# Wrong: the backslash is literal, the single quote still closes the string.
grep -- 'it\'s' report.txt
```

## Dialect notes

- In bash, `$'...'` ANSI-C quoting supports `\''` inside the notation, but it
  is a bash extension; do not rely on it for POSIX-compatible scripts.
- In zsh, `!` inside double quotes can trigger history expansion interactively;
  disable it with `setopt +o histexpand` or use single quotes.
- Windows cmd.exe uses `^` and double quotes; PowerShell uses backtick
  escaping. Neither follows the POSIX rules above.
