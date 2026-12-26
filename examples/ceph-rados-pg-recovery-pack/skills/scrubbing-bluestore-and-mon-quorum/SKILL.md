# Deep-Scrub Scheduling, BlueStore & Monitor Quorum

## Data Integrity Without Latency Spikes
- Restrict `osd_scrub_begin_hour` / `osd_scrub_end_hour` and `osd_max_scrubs=1` so weekly deep scrubs (CRC checksum verification against bit-rot) run off-peak without colliding with backup windows.
- Always run an odd number of Monitors (3 or 5) on separate failure domains with dedicated low-latency local SSDs for RocksDB mon-store and synchronized NTP/Chrony clocks (skew < 50 ms).
- Never deploy replicated pools with `size=2, min_size=1` for durable data; use `size=3, min_size=2` so a single disk failure + scrub mismatch never loses acknowledged writes.\n