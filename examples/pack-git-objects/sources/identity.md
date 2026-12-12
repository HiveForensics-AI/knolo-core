# Git object model — addressing and content identity

Git hashes the object type, a space, the decimal body length in bytes,
a NUL byte, and the body. For example, the empty blob hashes the seven
bytes consisting of the ASCII text "blob 0" followed by NUL. Its ID
depends on the repository's hash algorithm.

Within one object format, identical blob bytes give the same ID across
paths and repositories. Paths and file modes live in the tree. Renaming a
file changes the containing tree while preserving its blob ID. A commit
names its root tree and its parents, which lets a reader follow a snapshot
back through its history.
