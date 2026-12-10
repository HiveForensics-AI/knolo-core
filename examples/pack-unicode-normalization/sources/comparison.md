# Unicode normalization (UAX #15) — when to normalize and equal comparisons

Two strings that look identical can differ in code points, for example a
precomposed "é" (U+00E9) versus "e" plus a combining acute accent
(U+0065 U+0301). Compare strings in the same normalization form, and
preferably NFC, so canonical-equivalent inputs match. To test whether two
strings are canonically equivalent, normalize both to NFD or NFC and compare.
Normalization is idempotent: normalizing an already-normalized string returns
the same string.
