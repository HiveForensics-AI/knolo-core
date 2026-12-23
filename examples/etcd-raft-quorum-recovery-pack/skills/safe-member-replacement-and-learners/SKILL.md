# Safe Member Replacement with Learner Nodes

Adding an empty new voting member to a degraded 3-node cluster (2 healthy, 1 dead) WITHOUT removing the dead member FIRST creates a 4-node cluster requiring 3 votes — instantly dropping quorum to 2/4 and bricking the entire cluster!

## Zero-downtime replacement protocol

1. ALWAYS `etcdctl member remove <dead_member_id>` FIRST (confirming remaining 2 healthy members hold 2/2 quorum), NEVER add before removing on a degraded cluster!
2. Add the replacement node as a non-voting **learner** (`etcdctl member add <name> --peer-urls=... --learner`) so it streams snapshots and catches up to the leader's Raft log WITHOUT affecting quorum math!
3. Wait until the learner catches up cleanly, then run `etcdctl member promote <learner_id>` to bring the cluster cleanly back to 3/3 healthy voting members.
