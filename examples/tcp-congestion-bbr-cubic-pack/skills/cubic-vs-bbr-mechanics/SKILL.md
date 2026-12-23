# CUBIC vs BBR Congestion Control Mechanics

Linux defaults to `cubic` (loss-based congestion control), while `bbr` (Bottleneck Bandwidth and Round-trip propagation time) models delivery rate and minimum RTT directly. Choosing the wrong algorithm for the path degrades either throughput or fairness.

## When each algorithm shines (and where it hurts)

- **CUBIC** treats packet loss as congestion and cuts `cwnd` by 30% (`beta = 0.7`) on every loss event:
  - Performs reliably inside low-RTT, low-loss datacenter LANs and coexists predictably with legacy Reno/CUBIC peers.
  - Collapses sharply over high-BDP WAN / mobile / international paths with even `0.1%–1%` random non-congestion loss or deep router buffers (bufferbloat).
- **BBR** paces packets at the estimated bottleneck bandwidth (`BtlBw`) and periodically probes `RTprop` to keep queues shallow:
  - Delivers dramatically higher throughput and lower tail latency across lossy long-haul WANs, CDNs, and cross-region replication links.
  - **Caveat (BBRv1)**: in shallow-buffered links shared with CUBIC flows, BBRv1 can be overly aggressive and drive higher packet retransmit rates; evaluate BBRv2/v3 (Linux 6.x+) or ECN-aware pacing when mixing datacenter traffic, and ALWAYS measure retransmit ratio (`retrans/segs_out`) alongside throughput!
