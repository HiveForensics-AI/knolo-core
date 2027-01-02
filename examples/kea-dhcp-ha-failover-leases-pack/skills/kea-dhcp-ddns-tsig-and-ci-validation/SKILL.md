---
name: kea-dhcp-ddns-tsig-and-ci-validation
description: Prevent bad Kea DHCP config pushes and DNS spoofing by validating JSON with kea-dhcp4 -t in CI and signing kea-dhcp-ddns updates with TSIG.
---
# Safe Config Rollouts & DDNS Security

## Operations & Security
- Always validate Kea JSON configs in CI with `kea-dhcp4 -t /etc/kea/kea-dhcp4.conf` before reloading (`config-reload` API or systemd reload), preventing syntax errors from breaking subnet assignment.
- Authenticate all `kea-dhcp-ddns` forward/reverse zone updates to BIND 9 using dedicated HMAC-SHA256 `TSIG` keys and enable `ddns-qualifying-suffix` + `ddns-replace-client-name: when-not-present` to block clients from spoofing arbitrary hostnames.
- Keep static host reservations (`reservations-out-of-pool: true`) outside dynamic pool ranges to accelerate lease allocation.
