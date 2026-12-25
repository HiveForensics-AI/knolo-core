---
name: tone-placement
description: Old and new Vietnamese tone placement (hòa and hoà) are different strings that Unicode normalization does not unify. Read when matching text from mixed sources.
---

# Tone mark placement

## Hazard

Vietnamese writers use two placements for some syllables: `hòa` (tone on `o`)
and `hoà` (tone on `a`). The two are spelled with different precomposed
letters, so NFC and NFD leave them different. A literal search for one does not
find the other.

## Checklist

1. Do not expect Unicode normalization to unify the two placements.
2. For recall across sources, search a tone-free key and rank exact matches first.
3. Remember that a tone-free key also merges `ma`, `má`, `mà`, `mả`, `mã` and `mạ`.
4. Cite the source spelling, not the folded key.
