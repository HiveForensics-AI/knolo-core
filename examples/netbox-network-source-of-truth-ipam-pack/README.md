# NetBox Network Source of Truth (IPAM/DCIM), Webhook Automation, Custom Scripts & PostgreSQL HA Knowledge Pack

Original Apache-2.0 engineering runbook covering NetBox IPAM/VRF/VLAN modeling, scoped API tokens, Redis RQ background workers, and Terraform/Ansible inventory sync.

## Included Skills
- `ipam-vrf-prefix-modeling-and-uniqueness` - Strict NetBox IPAM Modeling & VRF/Prefix Uniqueness
- `scoped-api-tokens-and-rq-webhooks` - Least-Privilege API Tokens & Reliable RQ Webhook Workers
- `upgrades-postgres-backups-and-custom-validators` - Custom Validation Rules & Zero-Surprise NetBox Upgrades

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 245c1169731e30da455f9d06e3c21d1faa840c09055f440a052668e122e3b8dc`)
- Verified `stateRoot`: `sha256-c0c51f072f267d2d2015872629b24f5beaf898edcf4f14567e841291180962b1`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/netbox-network-source-of-truth-ipam-pack/build.mjs
node examples/netbox-network-source-of-truth-ipam-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
