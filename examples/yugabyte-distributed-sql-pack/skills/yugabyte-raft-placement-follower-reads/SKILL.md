# YugabyteDB Raft Leader Placement & Follower Reads

## Operational Rules
- Configure `modify_placement_info` with replication factor 3 across three failure domains and set preferred zones near primary write traffic to cut cross-AZ commit round-trips.
- Enable `yb_read_from_followers = on` with bounded `yb_follower_read_staleness_ms` (for example 30s) on read-only catalog queries to serve local-region traffic without hitting distant Raft leaders.
- Enforce tight clock skew bounds via NTP/Chrony (`max_clock_skew_usec <= 500000`) so Hybrid Logical Clock (HLC) read-restart retries remain rare.
- Drain Raft leaders gracefully via `yb-admin` blacklist before TServer maintenance so rolling upgrades complete with zero client transaction errors.

## Verification Checklist
- Check `hybrid_clock_skew` and `read_restart` metrics stay near zero across all TServers.
- Verify follower-read queries report local TServer execution in `EXPLAIN (ANALYZE, DIST)`.\n