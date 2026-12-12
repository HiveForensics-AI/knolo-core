# UUID (RFC 9562) — versions and their tradeoffs

Version 4 is random, with 122 random bits, and is used when uniqueness
without ordering is enough. Version 7 is time-ordered: the first 48 bits are
a Unix timestamp in milliseconds, so v7 UUIDs sort by creation time and index
well in databases, unlike v4. Version 1 and 6 also embed a timestamp but use
a clock sequence and node field and are not lexicographically sortable by raw
text. Version 5 and version 3 are name-based (SHA-1 and MD5) so the same
namespace and name yield the same UUID; version 8 is for custom layouts.
