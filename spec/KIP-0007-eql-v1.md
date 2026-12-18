# KIP-0007: Bounded EQL v1

Status: foundation implementation

KIP-0007 defines a read-only query surface over a mounted V5 Knowledge Image.
It does not alter V4 retrieval APIs, mutate objects, or evaluate authority and
policy decisions.

## Grammar

```text
FROM <kind|*>
  [WHERE <field> = <literal> AND <field> = <literal> ...]
  [SEARCH "text"]
  [LIMIT <positive integer>]
```

The keywords are case-insensitive. Supported fields are `id`, `kind`, and
scalar `meta.<key>` values. Literals are quoted strings, safe integers,
`true`, `false`, or `null`. `SEARCH` requires a non-empty quoted string and
matches every normalized term as a substring of the UTF-8 object bytes. The
limit defaults to 100 and is capped at 1000. An optional `textQuery` object on
a plan is not part of this grammar. Plans that omit it keep this substring
match and object-id order.

See [Text query](#text-query) for `textQuery` and its `matcher`.

KIP-0018 adds bounded equality joins and one-field deterministic ordering while
preserving the legacy plan and result roots when those clauses are absent.
Mutation statements, embedded expressions, authority checks, and policy
overrides remain unsupported.

## Canonical plan

The parser normalizes keyword spelling, text case, whitespace, field names, and
filter order. The plan is encoded as canonical CBOR:

```text
{
  "filters": [{"field": text, "op": "=", "value": scalar}],
  "kind": text|null,
  "limit": uint,
  "search": text|null,
  "source": "knowledge-image-v5",
  "version": 1|2
}
```

`planRoot` is:

```text
knolo:query-plan:v1\0 || canonical_cbor(plan)
```

## Text query

A plan may carry a `textQuery` object instead of `search`. It is not part of the EQL
grammar, and `search` must be `null` when it is present. It is part of the
canonical plan, so `planRoot` covers every key in it when `textQuery` and its
terms are records (see below for arrays):

```text
"textQuery": {
  "mode": "all"|"any"|"partial",
  "rank": "id"|"relevance",
  "terms": [{"text": text, "phrase": bool}],
  "matcher": "legacy-v1"|"unicode-nfkc-v2"      ; optional
}
```

When `matcher` is present, any other key in `textQuery` or in a term makes the
plan invalid, and `matcher` must be an enumerable data property (`planRoot`
does not hash a non-enumerable property, and reads an accessor, which can
return another value later). A plan without `matcher`
is validated as before the field existed: other keys are accepted and ignored
at execution; query history deserialization still drops an unknown
`textQuery` key and an unknown term key. Only own
properties of `textQuery` and of each term count: an inherited key, such as a
polluted `Object.prototype.matcher`, is ignored, also when query history is
validated in memory. When `matcher` is present it
must be one of the two strings; a JavaScript `matcher: undefined` is rejected
with the same error instead of reaching the CBOR encoder. An omitted `matcher`
means `legacy-v1`, and verifiers must not add the field. An omitted `matcher` and
an explicit `"legacy-v1"` give the same hits but different `planRoot` and
`resultRoot` values, because the canonical CBOR differs.

Object bytes are decoded as UTF-8 with the platform `TextDecoder` (WHATWG: an
invalid sequence becomes U+FFFD and a leading BOM is dropped). Each term counts
the whole-word occurrences of its folded text in the folded object text.
Occurrences may overlap: the search resumes one UTF-16 code unit after the
start of each match, so `go go` occurs three times in `go go go go`. Mode `all`
needs every term to occur, `any` and `partial` need one. With
`rank: "relevance"` hits sort by matched terms, then title occurrences, then body
occurrences (all descending), then object id. The title is the folded last
segment of `meta.path` (split on `/` and `\`), a newline, and the first line of the
folded text; the body is every later line. Lines split on `\n` or `\r\n` after
folding. Terms are folded once per query.

`legacy-v1` is the matcher every plan used before `matcher` existed and is frozen as
recorded: `toLowerCase()`, JavaScript `\s+` collapsed to one space, and a match is
rejected when the single UTF-16 unit before or after it is `\p{L}`. Its results
depend on the host's Unicode data.

`unicode-nfkc-v2` uses frozen Unicode 17.0.0 tables in `@knolo/core` and never calls
`String.prototype.normalize`, `toLowerCase` or a Unicode property regular expression,
so every host gives the same text-matching result (reference fixture:
`conformance/v5/query-v2-text-matcher.fixture.json`). Note that metadata
`where` filters, `joins`, `orderBy`, and index scalar keys retain v1 host
`toLowerCase()` semantics; mixed plans combining `textQuery` with non-ASCII
metadata filters on characters whose case folding changed across Unicode
versions (for example U+1C89/U+1C8A between Unicode 15 and 17) remain
host-dependent on the metadata leg:

1. **Stream-Safe.** UAX #15 Stream-Safe Text Format: a U+034F COMBINING
   GRAPHEME JOINER is inserted before a code point when the run of
   non-starters (counted in NFKD) would exceed 30. The inserted joiner blocks
   canonical reordering and composition and is removed after step 2. Text whose
   runs stay within 30 is unaffected. Past 30 the fold is not guaranteed to be
   idempotent: `a` + 29 × U+0316 + U+0345 + U+0301 folds to `a` + 29 × U+0316 +
   U+03B9 + U+0301 (the joiner keeps U+0301 from composing), and folding that
   again gives `a` + 29 × U+0316 + U+03AF.
2. **Fold.** `toNFKC_Casefold`: NFD, then each code point maps by `NFKC_Casefold`
   (DerivedNormalizationProps.txt), then NFC. This applies full case folding
   (`ß` becomes `ss`, final `ς` becomes `σ`, so `ΟΔΟΣ` matches in `ΟΔΟΣ.ΑΘΗΝΑΣ`),
   compatibility mappings (`ﬁ`, fullwidth and outlined letters) and removes
   default-ignorable code points such as U+00AD SOFT HYPHEN, U+034F, U+200B to
   U+200F, U+2060 and U+FEFF, so `information` matches `infor\u00ADmation` and
   `infor` does not. Combining marks stay: `cafe` does not match `café`. U+0130
   (`İ`) folds to `i` + U+0307, so `İstanbul` matches `İSTANBUL` but not `istanbul`;
   there is no Turkish-specific folding. Folding can lengthen text: U+FDFA
   folds to 18 UTF-16 code units, the largest expansion in Unicode 17.0, so
   folded text is at most 18 times the input. The TypeScript core chunks long
   unstable runs at safe starter and Stream-Safe boundaries so temporary
   folding buffers stay bounded, and does not keep folded object text from one
   object to the next, so the folded text it holds at any time is bounded by
   the largest object.
3. **White space.** Each run of Unicode 17.0 `White_Space` (U+0009 to U+000D,
   U+0020, U+0085, U+00A0, U+1680, U+2000 to U+200A, U+2028, U+2029, U+202F,
   U+205F, U+3000) becomes one U+0020, and the ends are trimmed, in the text
   and in each term.
4. **Boundaries.** A match is rejected when the whole code point before or
   after it has General_Category L* or M* in Unicode 17.0. Digits, `_`,
   punctuation, symbols and unassigned code points are boundaries.

A term that is empty after steps 1 to 3 (for example only default-ignorable
code points or white space) never occurs. A `unicode-nfkc-v2` term that is not
well-formed UTF-16 (a lone surrogate) makes the plan invalid: it could match half
of a supplementary character, and canonical CBOR would hash it as U+FFFD. For plans
with a `matcher`, query history applies the same rules to a recorded plan, in
memory and when it is deserialized, with one addition: it does not record a
`textQuery`, or a term, that is an array, even when the array carries the
expected own properties, because canonical CBOR encodes an array as an array,
without those properties. Query history also rejects such arrays without a
`matcher`.
`queryKnowledgeImageV5` takes one snapshot of its input plan before any other
read, with or without a `matcher`, and rejects them too. With or without a
`matcher`, it rejects a `textQuery` or a term that is an array or not a plain
object (prototype `Object.prototype` or `null`), a `terms` array that is not a
plain array (prototype `Array.prototype`, no own iterator), has extra keys or
has holes, and any own property that is non-enumerable, a symbol key or an
accessor, wherever it is in the plan. Only the strict rejection of unknown
`textQuery` and term keys is specific to plans with a `matcher`, and the
rejection of lone surrogates in terms is specific to `unicode-nfkc-v2`. Without
a `matcher`, deserialization keeps
its earlier rules: it drops an unknown `textQuery` key and an unknown term key.

Plan version: a plan whose `matcher` is `unicode-nfkc-v2` has `version: 2`, and
a plan with `version: 2` must have that matcher. Every other plan, including an
explicit `legacy-v1`, keeps `version: 1`. Query history applies the same rule.

The tables are generated by `packages/core/scripts/generate-unicode17-tables.mjs`
from UnicodeData.txt, DerivedNormalizationProps.txt and PropList.txt 17.0.0,
whose SHA-256 values the script pins. A later Unicode version needs a new
matcher name. Only the TypeScript core executes `textQuery`; the Python and Rust
cores parse EQL strings only. `conformance/v5/query-v1.fixture.json` holds one EQL
expression that every runtime replays, `conformance/v5/query-v2-text-matcher.fixture.json`
pins the committed `unicode-nfkc-v2` plan, result, and history roots, and the
full `textQuery` test vectors live in
`packages/core/test/fixtures/text-query-unicode-nfkc-v2.json` and
`text-query-legacy-v1.json`, next to `unicode17-normalization-test.json`
(parts 0 and 2 to 5 of NormalizationTest.txt 17.0.0 with the pinned fold of
every column, generated by
`packages/core/scripts/generate-unicode17-normalization-fixture.mjs`).

Query receipts bind the record version to the matcher. An
`openclaw-knolo-query-v1` record's plan omits `matcher` (`legacy-v1`). An
`openclaw-knolo-query-v2` record's plan carries `"matcher": "unicode-nfkc-v2"`.
A plan with an explicit `"legacy-v1"` executes and verifies as a query result,
but neither record version accepts it, and @knolo/tools never writes it. The
core verifier, @knolo/tools, the CLI and the receipt and bundle schemas
(redacted bundles included) apply the same rule. The receipt check that every
plan term comes from the human-readable `query` uses this fold and White_Space
collapse for `unicode-nfkc-v2` records, so it too is host-independent.

### Verifiers that do not know `matcher`

A plan with `matcher: "unicode-nfkc-v2"` has plan `version: 2`. Older
`@knolo/core` releases without matcher support (including `6.2.5` and `6.2.6`)
accept only plan `version: 1`, so they reject
such a plan before replay (`Malformed V5 query plan.`), whether the result
carries the `unicode-nfkc-v2` hits or the `legacy-v1` hits. They reject a query
history that contains a `unicode-nfkc-v2` entry the same way (`Malformed V5
query history plan.`). With `version: 1`, which this change does not accept for
`unicode-nfkc-v2`, such a verifier would replay the plan with `legacy-v1`:
measured with `cafe` over `cafe\u0301` and `cafe`, it rejects the honest
`unicode-nfkc-v2` result (`V5 query result root mismatch`) and accepts a result
that carries the `legacy-v1` hits under the same plan. Verifying
`unicode-nfkc-v2` results needs a core that knows the matcher.

## Result root

Objects are filtered, sorted by stable object identity, and truncated by the
plan limit. `resultRoot` is computed from the committed image root, plan root,
and ordered matching object IDs:

```text
knolo:query-result:v1\0 || canonical_cbor({
  "objectIds": [digest...],
  "planRoot": digest,
  "stateRoot": digest
})
```

Rust and TypeScript must produce identical plan roots, hit IDs, and result roots
for the same image and expression. Querying is snapshot-based and read-only.
Authority evaluation, result filtering by policy, indexes, and durable query
history remain subsequent work.
