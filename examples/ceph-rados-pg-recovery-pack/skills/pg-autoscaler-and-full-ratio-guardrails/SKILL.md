# Placement Group Ratios & Full-Ratio Safety

## Avoiding Cluster Write Lockout
- Target 100–200 PGs per OSD across active pools (use `pg_autoscale_mode=warn` on sensitive production pools so PG splits happen during controlled windows rather than unexpected traffic spikes).
- Keep `mon_osd_nearfull_ratio` (0.85), `mon_osd_backfillfull_ratio` (0.90), and `mon_osd_full_ratio` (0.95) strictly ordered with real spare capacity equal to at least one full failure domain (host or rack) so the cluster can finish healing after a node loss.
- Monitor `ceph osd df` variance; enable the Ceph `balancer` module in `upmap` mode so no single OSD hits `full` while the cluster average is 70%.\n