# Unicode normalization (UAX #15) — when to normalize and equal comparisons

To test canonical equivalence, normalize both strings to NFC and compare
their code points. NFD gives the same equivalence test. For example,
U+00E9 and U+0065 U+0301 have equal NFC strings. U+FF2B and U+004B
become equal under NFKC, which can be useful for a search key. Keep the
input separately when its exact spelling or bytes matter.

Each normalization form is idempotent. Reapplying the same form to its
output gives that output again. Joining two normalized strings can create
a new interaction at the boundary. Both U+0065 and U+0301 are NFC alone.
Their concatenation becomes U+00E9 under NFC. Normalize the joined text
when its normalized representation is required.

Source: [UAX #15, Concatenation of Normalized Strings](https://www.unicode.org/reports/tr15/#Concatenation).
