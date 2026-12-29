# Diagnosing 5-Second DNS Stalls (Linux Conntrack UDP Race)

When a pod issues `A` and `AAAA` UDP DNS queries in parallel from the exact same ephemeral source port through `kube-proxy` iptables DNAT/SNAT, two packets can race inside Linux `nf_conntrack` table insertion on separate CPUs — causing the kernel to drop one packet (`insert_failed`), triggering glibc's exact **5-second** UDP retry timeout!

## Proven cluster-wide fixes

- Deploy **Kubernetes NodeLocal DNSCache** (`nodelocaldns` DaemonSet): pods send DNS queries to a node-local IP (`169.254.20.10`) with `NOTRACK` iptables rules bypassing `nf_conntrack` completely, and NodeLocal DNSCache upgrades upstream CoreDNS queries to **TCP** (`force_tcp`)!
- Where NodeLocal DNSCache is not yet deployed, add pod `dnsConfig.options`:
  - `single-request-reopen` (opens a separate socket/port if A and AAAA collide) or `single-request` (serializes A/AAAA), plus `timeout: 2` and `attempts: 3`.
- Confirm conntrack drops empirically on nodes via `conntrack -S` (watch `insert_failed` and `drop` counters) and `nstat -az UdpInErrors`.
