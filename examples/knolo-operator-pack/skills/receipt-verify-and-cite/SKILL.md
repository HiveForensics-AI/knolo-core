---
name: receipt-verify-and-cite
description: What knolo receipt verify and cite check, what they do not, and how to read a failure.
---

# receipt-verify-and-cite

A receipt is a record that a search ran against an exact image and got an
exact result. It is an integrity check. It does not show that a claim in the
source text is true.

## The three commands

```bash
knolo receipt export <qr_id> --config knolo-mcp.json --redact --out r.json
knolo receipt verify r.json --pack <image.v5>
knolo receipt cite   r.json --pack <image.v5> --out answer.json
```

`export --redact` drops the caller identity and the record digest so the
bundle can be shared. The query text stays, because the plan is part of the
proof. If the question itself is private, do not share the receipt.

## What verify re-checks

It replays the query on the image you pass and compares:

- the image bytes and state root against the bundle's pin
- the policy against the image's policy root
- the plan, the result roots and each returned hit
- the authorization decision for the principal
- the hit count
- from `@knolo/core` builds that include the query-text check: that `match`
  is the value the replayed plan and result imply, and that every term the plan
  searched for comes from the `query` text

A change to any of these fails with a specific line, for example
`Receipt bundle pack byte digest mismatch.` or
`Receipt bundle query text does not match its plan.` Older builds accept an
edited `query` or `match` in a redacted bundle, so verify with a current
checkout before you trust a shared receipt.

## What verify does not cover

- `createdAt`, `durationMs`, `imageId` and the `start` and `end` of a returned
  span are labels. Editing them still verifies. Do not rely on them, and read
  the passage with `knolo_get` at the state root instead.
- A redacted bundle has no record digest, so nothing signs those labels.
- The query text can contain words the search dropped (stopwords, short words,
  `or`). Verify proves the text cannot name a different search. It does not
  prove the text has no extra filler words.
- The source passage can be wrong. Verify says the passage was returned.

## Reading cite

`cite` runs verify first and prints a `knolo-verified-answer-v1` object with the
bundle's SHA-256 and the pack pin. A failed cite prints nothing and writes
nothing. The object names the evidence. It does not cover your answer
sentence, so quote the passage next to it.

## Use it in an answer

Give the receipt id, the `imageId`, the `objectId` and the pack pin. Say
whether the match was `all` or `partial`. Say what was not found.
