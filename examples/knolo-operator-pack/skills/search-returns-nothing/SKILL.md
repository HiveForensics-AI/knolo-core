---
name: search-returns-nothing
description: Why knolo_search finds nothing, with the exact matching rules.
---

# search-returns-nothing

An empty `hits` array is a normal answer, and it still writes a receipt.
Check these rules before concluding the image lacks the fact.

## Matching rules

- The query is lowercased, so case never matters.
- Each word must match a whole word. `refund` does not match `refunds`, and
  `enter` does not match `enterprise`. Search for the form the text uses.
- Words shorter than 3 characters are dropped, and so are common stopwords
  such as `the`, `of` and `is`.
- If every word is dropped, nothing is left to match. The result has
  `match: "none"`.
- All remaining words must appear. `OR` (uppercase or lowercase) between words
  switches the query to "any of these".
- Quotes make one exact phrase: `"enterprise refunds"` needs those two words
  next to each other. Inside a phrase, escape a quote with `\"`.

## The match field

| `match`   | Meaning                                       |
| --------- | --------------------------------------------- |
| `all`     | Every kept term hit                           |
| `any`     | The query used `OR` and at least one term hit |
| `partial` | Not every term hit, but at least one did      |
| `none`    | Nothing hit, or every word was dropped        |

`partial` hits are weaker evidence than `all`. A careful answer says which one
it had.

## Worked examples on a chunk that says "Annual enterprise refunds are available within 30 days."

| Query                  | Result                                    |
| ---------------------- | ----------------------------------------- |
| `enterprise refunds`   | hit, `all`                                |
| `Enterprise Refunds`   | the same hit; case is ignored             |
| `"enterprise refunds"` | hit; the phrase is contiguous in the text |
| `refund`               | no hit; the text has `refunds`            |
| `the of is`            | no hit; every word is dropped             |
| `kubernetes ingress`   | no hit                                    |

## What to do with no hits

1. Try the singular and plural forms and one synonym, one at a time.
2. Try fewer words. Long queries fail when one word is absent.
3. Use `knolo_status` to confirm the image is mounted and `ready`.
4. If it is still empty, say the image has no evidence for the question. Do
   not fill the gap from memory and attach the receipt as if it supported it.
