---
name: pointer-review
description: Review JSON Pointer escaping and array paths in patches.
---

# JSON Patch pointer review

Check JSON Pointer paths before approving a JSON Patch. The empty pointer identifies the document root. A slash introduces each reference token. Within a token, encode a literal tilde as ~0 and a literal slash as ~1.

## Review procedure

1. Decode ~1 before ~0. For example, ~01 represents the literal token ~1.
2. Distinguish an empty pointer from a slash, which selects an object member with an empty name.
3. For an array, verify the index against the current array length. The dash token denotes the append position for add.
4. For move and copy, inspect both the source and destination. A move cannot place a value inside its own descendant.
5. Test paths against the evolving document and record errors with the operation index.

## Example

The pointer /labels/team~1name selects the member named team/name inside labels. A path through an absent parent fails even if the last token would be a valid new member.

Source: RFC 6901 sections 3 through 5 and RFC 6902 section 4.
