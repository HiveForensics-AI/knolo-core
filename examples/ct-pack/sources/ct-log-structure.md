# Certificate Transparency log structure (RFC 6962)

Certificate Transparency (CT) makes certificate issuance auditable: every certificate
a CA issues is appended to public logs, and clients can demand proof that it is there.
This note is an original summary of RFC 6962 sections 2 and 3.

## The log

A log is an append-only Merkle tree of entries. Each entry is a leaf:

```
leaf_input  = struct { version, leaf_type, timestamped_entry }
MerkleLeafHash(entry) = SHA-256(0x00 || leaf_input)
```

The `0x00` prefix is domain separation: a leaf hash can never equal an interior node
hash.

## Interior nodes

```
MerkleTreeHash(left, right) = SHA-256(0x01 || left || right)
```

The root of a tree with `n` leaves is defined recursively: for `n = 1` it is the leaf;
otherwise split at the largest power of two smaller than `n`, hash the left subtree,
then the right subtree, combine. This "split at the largest power of two" rule matters:
a verifier that builds a tree by pairing adjacent nodes returns a different root for
non-power-of-two sizes.

## Signed Tree Head

The log publishes:

```
TreeHeadSignature = sign(version || signature_type || timestamp || tree_size || root_hash)
```

`tree_size` and `root_hash` together are the log's claim about its state. A client
that stores a tree head can later demand an inclusion proof against it, or a
consistency proof between two heads.

## Logs and monitors

- **Logs** append certificates and serve proofs.
- **Monitors** watch for misissued certificates and inconsistent heads.
- **Auditors** (clients) verify SCTs and proofs.
- **Gossip** distributes heads so split views are detectable.
