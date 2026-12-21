# Retrieval and Memory Laundering

## Hazard

Retrieval and memory turn untrusted content into long-lived context. A
poisoned document can be indexed once and returned to many future sessions.
Agent-written notes or summaries can launder an injected instruction into a
trusted memory store. A stale or revoked source can keep influencing answers
after it has changed.

## Controls

1. Tag each stored item with its origin, author or process, ingest time,
   trust tier, and source digest. Never merge an unverified item into the
   same trust tier as an operator-approved one.
2. Keep retrieval read-only unless a separate reviewed path writes new
   knowledge. An agent must not silently promote its own output into the
   canonical pack.
3. Pin a Knowledge Image by content digest and state root. Record which
   image digest was queried, and re-verify it before answering so a modified
   or replaced image is rejected.
4. Expire or revoke items that no longer have a valid source. Keep a
   tombstone or version marker so a previously cached copy cannot be recalled
   as current.
5. Keep retrieval receipts. A receipt can prove which object ids and state
   root were used even though it cannot prove the content is true.

## Review questions

- Can an attacker cause a document to enter the index without review?
- Does the query path write back into the same store it reads?
- Are near-duplicate fragments from one poisoned source treated as
  independent evidence?
- Can a caller see the provenance of every returned hit?
