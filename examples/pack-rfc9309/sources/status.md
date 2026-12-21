# robots.txt (RFC 9309) — fetching and status codes

After a successful fetch, a crawler must follow every parseable rule. A
4xx response means the file is unavailable and the crawler may access
resources. On a 5xx response or network failure, it must assume complete
disallow. After prolonged unreachability (the RFC gives 30 days as an
example), it may treat the file as unavailable or keep using a cached copy.

Crawlers should normally refresh cached rules within 24 hours. An
unreachable file is an exception. See RFC 9309 sections 2.3.1 and 2.4.
