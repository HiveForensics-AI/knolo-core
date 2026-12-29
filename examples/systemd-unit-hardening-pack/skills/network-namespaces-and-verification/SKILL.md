# Network Surface Restriction and Verification

Constricting address families and verifying exposure quantitatively ensures unit hardening does not regress over releases.

## Address family and IP allowlisting

- Set `RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6` for standard network daemons (omit `AF_INET`/`AF_INET6` entirely for local-only workers, or set `PrivateNetwork=yes` for offline batch processors).
- Exclude `AF_PACKET`, `AF_NETLINK`, and `AF_VSOCK` unless the unit actively manages routing tables or packet capture.
- Use `IPAddressDeny=any` combined with targeted `IPAddressAllow=localhost 10.0.0.0/8` (backed by cgroup BPF filters) to block outbound SSRF and metadata-endpoint reachability (`169.254.169.254`) at the kernel cgroup layer.
- Set `RestrictNamespaces=yes` and `RestrictRealtime=yes` unless the service intentionally spawns nested namespaces or real-time threads.

## Auditing and regression checks

- Run `systemd-analyze verify /etc/systemd/system/<unit>.service` to catch directive typos or invalid unit ordering before reload.
- Run `systemd-analyze security <unit>.service` to inspect the exposure score (target `< 2.0 SAFE` for network-facing daemons and `< 1.0` for isolated workers) and review every remaining `UNSAFE` / `EXPOSED` row explicitly.
- Keep unit hardening drop-ins under `/etc/systemd/system/<unit>.service.d/hardening.conf` so upstream package upgrades do not silently overwrite local sandbox directives.
