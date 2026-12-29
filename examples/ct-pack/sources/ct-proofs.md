# Inclusion and consistency proofs

This note is an original summary of RFC 6962 section 2.1.1 to 2.1.3 and the audit
algorithms in the accompanying reference.

## Inclusion proof

An inclusion proof for leaf `m` in a tree of `size` leaves is the list of sibling
hashes on the path from the leaf to the root. Verification:

```
fn = m
sn = size - 1
r  = leaf_hash
for p in proof:
    if sn == 0: fail (proof too long)
    if fn is odd or fn == sn:
        r = H(p, r)
        while fn is even and fn != 0:
            fn = fn >> 1
            sn = sn >> 1
    else:
        r = H(r, p)
    fn = fn >> 1
    sn = sn >> 1
if sn != 0: fail (proof too short)
if r != root_hash: fail
```

The two conditions that are easy to get wrong:

- `fn == sn` means the current node is the rightmost and must be hashed on the right.
- The trailing `sn != 0` check catches a truncated proof.

## Consistency proof

A consistency proof shows a tree of `size_1` is a prefix of a tree of `size_2`. It is
verified by recomputing both roots from the proof and comparing them to the two stored
heads. A proof for `size_1 == size_2` is empty; for `size_1 == 0` it is also empty
because the empty tree is a prefix of everything.

## Tree head checks

- `tree_size` must be a positive integer that fits the log's declared maximum.
- `root_hash` is 32 bytes.
- The timestamp must be in a window around now, or an old head could be replayed.
- A head is trusted only if it is signed by the log's key and the key is the one the
  client pinned.

## Second preimage

Because leaves are prefixed `0x00` and nodes `0x01`, a leaf cannot be mistaken for an
interior node. A verifier that drops the prefixes reopens that attack.
