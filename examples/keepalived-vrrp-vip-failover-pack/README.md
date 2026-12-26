# Keepalived VRRP Virtual IP Failover, Split-Brain Prevention & Track Scripts Knowledge Pack

High-availability Linux networking runbooks for Keepalived VRRP unicast peers, non-preempt stability, track script weighting, and split-brain checks.

## Included Skills
- `keepalived-vrrp-unicast-and-nopreempt` - VRRP Unicast Peers, nopreempt Anti-Flapping & Non-Local Bind Sysctl
- `keepalived-track-scripts-and-weights` - Safe vrrp_script Timeouts, Negative Weights & Dedicated Unprivileged User
- `keepalived-split-brain-and-garp-hygiene` - Gratuitous ARP Refresh, Firewall Protocol 112 & Dual-Master Detection

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 0d5136e433cd9abbd7b45545ab0c95b77a4f55063ed92c8ff094babb1dac8343`)
- Verified `stateRoot`: `sha256-235aaaa0191379fa0a6dfe2ef0b4c1e4b7e807eee8bee9af1cb2b45af3283213`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/keepalived-vrrp-vip-failover-pack/build.mjs
node examples/keepalived-vrrp-vip-failover-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
