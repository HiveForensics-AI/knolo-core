# JetStream Operational Triage and Safe Rolling Restarts

Because every stream and consumer is an independent Raft group, restarting two servers simultaneously breaks R3 quorum across every stream hosted on both nodes.

## Safe maintenance and triage checks

- Before restarting any NATS server during upgrades, run `nats server report jetstream` and `nats stream report` to confirm zero streams are currently missing replicas or catching up, then enter **lame-duck mode** (`nats-server --signal ldm`) and step down JetStream leaders cleanly (`nats server raft step-down` / `nats stream cluster step-down`).
- Never wipe a server's JetStream storage directory and bring it back with the SAME `server_name` without first evicting/removing the dead peer (`nats server cluster peer-remove`), because an empty node rejoining with an old Raft identity risks Raft log divergence or stuck catch-up loops!
- Monitor `$JS.EVENT.ADVISORY.STREAM.LEADER_ELECTED.*` and Raft leader election churn to spot disk I/O saturation or noisy networks before consumers stall.
