# Zip Slip and Archive Path Traversal

## Hazard

Extracting untrusted ZIP, TAR, JAR, WHL, DOCX, XLSX, or EPUB entries without strict canonical destination checks allows an archive member such as `../../.ssh/authorized_keys` or `a\..\..\evil.sh` to write outside the target directory. A common incomplete fix checks `targetPath.startsWith(destRoot)` without a trailing path separator, which permits sibling-directory escapes such as `/tmp/out` matching `/tmp/out2/evil.txt`.

## Checklist

1. Reject any entry name containing NUL bytes (`\x00`), ASCII control characters, leading `/` or `\`, Windows drive prefixes (`C:` or `\\?\`), or UNC paths (`\\server\share`).
2. Normalize both POSIX `/` and Windows `\` separators before splitting path segments, and reject any segment equal to `..` (or `.` when ambiguous after decoding).
3. Resolve the destination path with `path.resolve(destRoot, normalizedEntry)` and require exact containment using the separator boundary: `resolved.startsWith(path.resolve(destRoot) + path.sep)`. Never rely on a bare `startsWith(destRoot)` check.
4. Reject archive entries whose type is symlink, hardlink, FIFO, socket, block device, or character device unless a dedicated, sandboxed extractor explicitly models link targets and verifies both link path and resolved target stay within `destRoot`.
5. Before creating or opening any extracted file, verify existing parent directories are real directories (not symlinks or junctions) and open output files with `O_NOFOLLOW` where supported.
6. Check for case-insensitive collisions (for example `README.md` vs `readme.md`) and duplicate entry names inside the same archive so later entries cannot silently shadow validated ones.
