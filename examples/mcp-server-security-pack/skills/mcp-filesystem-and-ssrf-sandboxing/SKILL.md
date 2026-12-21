# MCP Filesystem Containment and SSRF Defenses

## Hazard

MCP tools that read local repositories, write artifacts, or fetch remote URLs are prime targets for indirect prompt injection. Lexical path checks (`path.resolve`) alone fail against symlinks, Windows directory junctions, drive-relative paths (`C:secret`), and TOCTOU races (`existsSync` followed by `writeFileSync`), while naive `fetch` calls allow SSRF into loopback services, internal networks, or cloud metadata endpoints (`169.254.169.254`) via HTTP redirects or DNS rebinding.

## Checklist

1. Validate every relative path before joining: reject NUL bytes (`\0`), ASCII control characters, backslashes in POSIX manifests, `.` / `..` segments, and Windows drive-letter prefixes (`^[A-Za-z]:`).
2. Enforce symlink and junction containment on reads and writes by walking each segment with `lstat` and confirming `realpath` stays strictly inside `realpath(baseDir)`—never trust lexical `startsWith` alone.
3. Prevent TOCTOU overwrite races and dangling-symlink clobbering by writing new files exclusively (`flag: 'wx'` / `O_CREAT | O_EXCL`) and bounding reads via `fstat` on an already-opened file descriptor (`O_RDONLY | O_NONBLOCK`).
4. For outbound HTTP tools, require `https:` (unless local dev is explicitly opted in), disable automatic redirects (`redirect: 'manual'`), re-validate every redirect hop URL, and resolve DNS before connecting to block loopback, RFC 1918, link-local (`169.254.0.0/16`, `fe80::/10`), and IPv4-mapped IPv6 (`::ffff:127.0.0.1`) addresses.
5. Bound both response headers and streamed response bodies with an explicit byte limit and timeout so slow-loris or oversized responses cannot OOM the MCP server.
