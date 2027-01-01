---
name: systemd-sandboxing-and-nofile-tuning
description: Run ssserver under an unprivileged account with raised NOFILE limits and kernel TCP tuning.
---
# systemd Sandboxing & File Descriptor Limits

## Operational Guidance
- Configure LimitNOFILE=65536, DynamicUser=yes, ProtectSystem=strict, and CapabilityBoundingSet=CAP_NET_BIND_SERVICE in the ssserver systemd unit.
- Enable TCP BBR congestion control and inspect ssserver metrics or journald connection-error logs for replay rejections.
