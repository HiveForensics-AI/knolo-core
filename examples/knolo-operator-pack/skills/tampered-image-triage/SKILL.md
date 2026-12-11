---
name: tampered-image-triage
description: What to do when an image or a receipt fails verification.
---

# tampered-image-triage

A failed check is information. Do not work around it.

## Image bytes

`knolo verify <image.v5>` exits 0 and prints `"verified": true` with the
state root and commit digest when the image is intact. It exits 1 and prints
one line when it is not:

```text
knolo: V5 segment digest mismatch: 3.
```

The number is the segment that failed. A single flipped byte is enough. In the
MCP server the same image fails at startup with `IMAGE_INVALID ... does not
match its SHA-256 pin`, so it never serves a hit.

## Receipts

| Failure line                                           | Meaning                                              |
| ------------------------------------------------------ | ---------------------------------------------------- |
| `Receipt bundle pack byte digest mismatch.`            | The image you passed is not the one the receipt used |
| `Receipt bundle state root mismatch.`                  | A pin in the bundle was edited                       |
| `Receipt bundle hit count mismatch.`                   | The count disagrees with the authorized hits         |
| `Receipt bundle query result mismatch: ...`            | The plan or the result roots were changed            |
| `Receipt bundle authorization mismatch.`               | The decision does not follow from the policy         |
| `Receipt bundle query text does not match its plan.`   | The shown query names a different search             |
| `Receipt bundle match does not agree with its result.` | `match` says something the replay does not           |

## Order of work

1. Do not edit pins to match. That only hides the problem.
2. Get the image again from its source and compare its SHA-256 with the
   publisher's `pins.json` or receipt.
3. If you copied it through Git on Windows, check line endings. A CRLF
   conversion changes bytes. Binary images need `-text` in `.gitattributes`.
4. If the bytes match the publisher's pin but verify still fails, stop and
   report it. Include the one-line error and the two SHA-256 values.
5. If a receipt fails and the image passes, discard the receipt and ask for a
   fresh one. Do not repair it by hand.
