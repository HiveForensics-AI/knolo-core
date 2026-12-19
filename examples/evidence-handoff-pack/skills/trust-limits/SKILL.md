# Receipt limits and evidence origin

## Receipt limits

A Knolo receipt records which query and authorization result replay against a
pinned Knowledge Image. It does not authenticate the collector, establish that
a custody event happened or prove that the retrieved guidance is correct.
Keep receipt verification and evidence-handoff assessment as separate results.

## Manifest trust

Comparing a file with a manifest supplied by the same unknown sender establishes
only agreement between those inputs. A separate expected manifest pin adds a
comparison with the reviewer's earlier reference. The reference still needs
its own trusted distribution and identity process. A hash is not a signature.

## Public pack boundary

Publish reusable procedures and synthetic fixtures. Keep real evidence files,
private notes, memory, transcripts, credentials and identifying case details
out of a public Knowledge Pack. This example's build reads only its original
skills directory and leaves all other Box scopes empty.

## Demonstration rule

Rule `trust-limits` always reports `originAuthenticated: false` and
`claimTruthEstablished: false`. Even READY_FOR_REVIEW does not change these
fields. The custody-gap fixture illustrates that a receipt can verify while
the supplied handoff remains on hold.
