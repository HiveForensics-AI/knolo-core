# Apache APISIX Radixtree Routes, etcd Quorum & Zero-Downtime Plugin Hot-Reload Knowledge Pack

Cloud-native API gateway engineering for Apache APISIX etcd HA separation, radixtree route priorities, limit-count Redis policies, and Admin API security.

## Included Skills
- `apisix-etcd-ha-and-admin-security` - Dedicated etcd Quorum, Admin API Allowlists & Standalone YAML Mode
- `apisix-route-priority-and-upstream-checks` - Radixtree Route Priority, Upstream Active/Passive Checks & Keepalive Alignment
- `apisix-plugins-ratelimit-and-lua-safety` - Redis limit-count / limit-req Plugins, Custom Lua Non-Blocking Rules & OTel Tracing

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 4a6cbdf1546dce00067ae98e819898551fe69e4da9f47fca1dca6db511f6d5e5`)
- Verified `stateRoot`: `sha256-e58928dc53e75a32cd8e929b82e4972d511243908c3dda137c8da947f4624b6d`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/apisix-etcd-routes-plugins-pack/build.mjs
node examples/apisix-etcd-routes-plugins-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
