---
name: fts5-query-escaping
description: Safely escape untrusted user queries before passing them to SQLite FTS5 MATCH so punctuation, operators, and UUIDs never throw syntax errors.
---

# FTS5 Query Escaping

## When to apply
Any local search endpoint or agent tool that forwards raw user text, file names, UUIDs, or stack-trace snippets into `WHERE docs_fts MATCH ?`.

## Core rules
1. **Treat raw user input as data, never as FTS5 grammar.** Characters such as `"`, `-`, `*`, `+`, `:`, `^`, `(`, `)`, and uppercase operators (`AND`, `OR`, `NOT`, `NEAR`) change query meaning or raise `fts5: syntax error`.
2. **Enforce both byte-length and token-count caps.** Truncate or reject raw inputs exceeding e.g. `512` UTF-8 bytes and `24` tokens before constructing the `MATCH` expression so latency stays bounded.
3. **Tokenize and double-quote each bare token (or quote the full sequence for exact order).** Joining `"tok1" "tok2"` uses implicit `AND` (order-independent). When order matters (e.g., UUIDs like `550e8400-e29b-41d4-a716-446655440000`), emit a phrase query `"tok1 tok2"` so reversed tokens do not falsely match.
4. **Add prefix wildcards outside quotes only when intended.** `"sql"*` is valid prefix search; `"sql*"` ignores `*` inside quotes.

## Minimal safe helper (JavaScript)
```js
const encoder = new TextEncoder();

export function toSafeFts5Query(
  raw,
  { phrase = false, prefixLast = false, maxBytes = 512, maxTokens = 24 } = {}
) {
  let text = String(raw || '').normalize('NFC');
  if (encoder.encode(text).length > maxBytes) {
    text = text.slice(0, maxBytes);
    while (encoder.encode(text).length > maxBytes) text = text.slice(0, -1);
  }
  const tokens = text.match(/[\p{L}\p{N}_]+/gu) || [];
  if (tokens.length === 0) return null;
  const bounded = tokens.slice(0, maxTokens).map((tok) => tok.replace(/"/g, '""'));
  if (phrase) {
    return `"${bounded.join(' ')}"`;
  }
  return bounded
    .map((tok, idx, arr) =>
      prefixLast && idx === arr.length - 1 && tok.length >= 2 ? `"${tok}"*` : `"${tok}"`
    )
    .join(' ');
}
```

## Verification checks
- Querying `foo-bar:baz (test) NOT "unclosed` executes cleanly without throwing `SQLITE_ERROR`.
- With `phrase: true`, UUID `550e8400-e29b-41d4-a716-446655440000` matches the exact ordered token sequence and rejects reversed token order.
- Returning `null` for punctuation-only input skips executing `MATCH ''`, which raises a syntax error in SQLite FTS5.
- Oversized UTF-8 input is bounded cleanly without splitting a multibyte code point.
