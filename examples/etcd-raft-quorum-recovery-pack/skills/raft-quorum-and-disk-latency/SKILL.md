# etcd Raft Quorum Sizing and Disk `fdatasync` Budgets

etcd commits every cluster mutation through Raft consensus and synchronous WAL `fdatasync()`. Slow disks — NOT CPU — are the #1 cause of Kubernetes control-plane leader elections and API timeouts.

## Quorum and storage invariants

- Deploy **3** (tolerates 1 failure) or **5** (tolerates 2 failures) voting members across distinct failure domains. Never deploy 2 or 4 members (4 tolerates the exact same 1 failure as 3 while increasing write quorum from 2 to 3!). Never exceed 7 members.
- Measure `etcd_disk_wal_fsync_duration_seconds` (target **p99 < 10ms**; `> 25ms` triggers leader-election instability!) and `etcd_disk_backend_commit_duration_seconds` (target p99 `< 25ms`) on dedicated local NVMe/SSD drives — NEVER share etcd WAL disks with noisy container image pulls, logging, or network-attached HDDs!
- Size `--heartbeat-interval` (default `100ms`) above inter-node RTT and `--election-timeout` (default `1000ms`) to `5x–10x` heartbeat interval; never lower them blindly on multi-AZ links.
