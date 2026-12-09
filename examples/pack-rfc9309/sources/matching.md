# robots.txt (RFC 9309) — rule matching

When several rules match a path, the most specific (longest) match decides,
not the first line. The `*` token matches any run of characters; a trailing
`$` anchors the end of the path. A rule with an empty Disallow value
disallows nothing.
