# Git object model — the four object types

A Git repository stores four object types. A blob holds file content. A
tree holds a list of entries, each naming a mode, a type, a 20-byte object
id (SHA-1 or SHA-256, depending on the repository), and a name; a tree entry
may point to a blob or a sub-tree. A commit holds a tree id, zero or more
parent commit ids, an author, a committer, and a message. An annotated tag
holds an object id, an object type, a tag name, a tagger, and a message.
