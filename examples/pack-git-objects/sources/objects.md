# Git object model — the four object types

A blob holds the bytes of a file. A tree maps names to objects. Each raw
tree entry starts with an octal mode in ASCII, a space, the entry name,
and a NUL byte. The object ID follows as 20 raw bytes in a SHA-1 repository
or 32 in a SHA-256 repository. The mode identifies the kind of entry.
Regular files and symbolic links point to blobs. Directories point to
trees. A submodule entry (mode 160000) records a commit in another
repository. The superproject can store that entry without having the commit.

A commit records its root tree, zero or more parents, author and committer
information, and a message. An annotated tag records the target object's
ID and type, the tag name, and a message. It normally also names a tagger.
