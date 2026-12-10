# Git object model — addressing and content identity

Every object is named by the hash of its header and body. The header is the
object type, a space, the body length in bytes, and a NUL byte, followed by
the body. Because the id covers the exact bytes, changing any content
changes the id. A tree points to blobs and sub-trees by id, so identical
content under two paths shares one blob. A commit points to its root tree
and its parents, so history is a graph of immutable objects. This is why Git
is content-addressed: two files with the same bytes always have the same
blob id, and a commit id fixes the entire tree it names.
