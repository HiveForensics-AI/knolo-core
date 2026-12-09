# robots.txt (RFC 9309) — fetching and status codes

A 2xx response means the rules apply; a 4xx means there are no restrictions;
a 5xx or a network error means the crawler treats the site as disallowed for
a short time, then retries. Crawl-delay is advisory only and is not part of
RFC 9309. Sitemap is an extension that lists absolute URLs.
