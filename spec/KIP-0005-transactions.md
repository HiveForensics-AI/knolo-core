# KIP-0005: Single-writer transactions

Status: implemented foundation feature

`KnowledgeImageStoreV5` maintains one committed image and permits one active
writer transaction. Readers call `snapshot()` and receive detached immutable
state. A transaction records the base commit digest, stages new objects, and
creates one child commit.

The child commit:

- sets `parents` to the base commit digest;
- increments `sequence` by one;
- retains all prior objects and events;
- appends events for staged objects;
- recomputes object, event, transaction, commit, and state roots;
- derives fresh views when objects are staged. An empty transaction retains
  the base commit's view names and digests because its objects and events
  are unchanged.

Commit rejects a transaction that is not the store's active writer or whose base
commit is no longer current. Rollback releases the writer slot without changing
the committed image.

This release intentionally does not provide concurrent writers, durable file
locking beyond the Node adapter, or transaction signatures. Sync summaries,
conflict planning/application, and authority evaluation are defined by the
subsequent KIP contracts without changing this single-writer transaction
boundary.
