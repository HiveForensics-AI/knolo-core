# Keepalived VRRP Unicast Failover, Health Track Scripts & Split-Brain Guard Pack

Original Apache-2.0 engineering runbook covering Keepalived VRRP unicast_peer on cloud/VLANs, nopreempt stability, track_script weights, and GARP refresh tuning.

## Included Skills
- `unicast-vrrp-and-nopreempt-stability` - Unicast VRRP Peers & nopreempt Flap Prevention
- `track-scripts-and-nonlocal-bind` - Least-Privilege Health Track Scripts & ip_nonlocal_bind

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 99802f9b02d72c343dfb580656ae7e1481b3ab222a100c6800fb0dbb1ebe1e7e`)
- Verified `stateRoot`: `sha256-9bf630073d1005d061bcb43d4d66bb55d6482986bdcca59ef95bcf679c6c0949`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/keepalived-vrrp-unicast-track-script-ha-pack/build.mjs
node examples/keepalived-vrrp-unicast-track-script-ha-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
