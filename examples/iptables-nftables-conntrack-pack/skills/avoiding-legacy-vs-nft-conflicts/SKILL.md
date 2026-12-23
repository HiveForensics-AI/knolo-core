# Avoiding Split-Brain Between `iptables-legacy` and `nftables`

Linux kernels can run BOTH legacy `xtables` (`iptables-legacy`) AND `nf_tables` (`nft` / `iptables-nft`) hooks simultaneously — packets must pass **BOTH** firewalls, creating baffling silent drops where `nft list ruleset` looks completely open while an invisible `iptables-legacy` rule drops traffic!

## Operational consistency rules

- Inspect BOTH backends during incident triage: `iptables-legacy-save`, `ip6tables-legacy-save`, AND `nft list ruleset`.
- Standardize the entire host (OS firewall, Docker, containerd/CNI, `kube-proxy`) onto ONE backend (modern `nftables` / `iptables-nft`); verify `update-alternatives --display iptables` matches what container runtimes invoke.
- Remember Docker's `DOCKER-USER` chain / NAT behavior: publishing a container port with `-p 8080:8080` inserts `PREROUTING` DNAT + `FORWARD` rules that bypass the host `INPUT` chain completely — bind container ports explicitly to loopback (`-p 127.0.0.1:8080:8080`) or enforce ingress policy inside `FORWARD` / `DOCKER-USER`!
