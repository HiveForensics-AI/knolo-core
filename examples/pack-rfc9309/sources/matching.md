# robots.txt (RFC 9309) — rule matching

When several rules match a path, the rule matching the most octets wins.
For equivalent Allow and Disallow rules, a crawler should use Allow. An
empty Disallow value disallows nothing. The `*` wildcard can match zero
or more characters, and a trailing `$` anchors the end of a match.

For example, with `Disallow: /drafts/` and `Allow: /drafts/public/`, the
longer Allow rule wins for `/drafts/public/index.html`. See RFC 9309
sections 2.2.2 and 2.2.3.
