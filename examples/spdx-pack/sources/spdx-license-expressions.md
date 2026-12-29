# SPDX license expressions

An SPDX license expression describes the licensing of a package or file in one
string. This note is an original summary of the SPDX specification, Annex D.

## Grammar

```
 expression = simple-expression | compound-expression
 simple     = license-id ["+"] | license-id "WITH" exception-id | LicenseRef-id
 compound   = expression "AND" expression | expression "OR" expression
```

Examples:

```
MIT
Apache-2.0
GPL-2.0-only
GPL-2.0-or-later            (or GPL-2.0+)
GPL-2.0-only WITH Classpath-exception-2.0
MIT OR Apache-2.0
(MIT AND BSD-3-Clause) OR Apache-2.0
LicenseRef-my-company-eula
```

## Operators

- `AND` binds tighter than `OR`? No: `AND` and `OR` are both resolved by
  parentheses; without them the convention is left-to-right with `AND` at higher
  precedence in most parsers, so always parenthesize when mixing.
- `WITH` attaches an exception to exactly one license id, not to a parenthesized
  expression.
- Operators are case-sensitive uppercase in the canonical form.

## License ids

Ids come from the SPDX License List, versioned (`licenseListVersion`). A document
that uses an id from a newer list than the consumer's is unreadable until the list is
updated. Ids are matched exactly: `Apache-2.0`, not `Apache 2.0` or `apache-2.0`.

## Special values

| Value | Meaning |
| --- | --- |
| `NOASSERTION` | No claim was made (unknown) |
| `NONE` | Known to be no license |

These are not license ids and cannot be combined with `AND`/`OR`/`WITH` in the same
way; treat them as distinct states.

## Deprecated ids

`GPL-2.0` was deprecated because it is ambiguous between "only" and "or later".
Use `GPL-2.0-only` or `GPL-2.0-or-later`. A tool that normalizes old ids must keep
the ambiguity decision explicit.
