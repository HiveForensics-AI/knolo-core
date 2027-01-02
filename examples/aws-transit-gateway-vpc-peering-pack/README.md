# AWS Transit Gateway Route Isolation, Appliance Mode & Multi-Account RAM Sharing Knowledge Pack

Enterprise AWS multi-VPC networking for Transit Gateway route-table segmentation, stateful firewall Appliance Mode, RAM sharing, and cross-AZ data-transfer control.

## Included Skills
- `tgw-route-table-isolation-and-segmentation` - Dedicated TGW Route Tables (Prod/NonProd/Inspection) & Disabling Default Propagation
- `tgw-appliance-mode-and-symmetric-routing` - Enabling Appliance Mode for Stateful Firewalls & Avoiding Cross-AZ Asymmetric Drops
- `tgw-ram-sharing-and-flow-logs` - AWS RAM Multi-Account Sharing, Auto-Accept Discipline & TGW Flow Logs

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: d304db328a78ece2e560c266730743a4c1a3d99a0c7fc77a6bd8d9a21ff6360f`)
- Verified `stateRoot`: `sha256-a363121ece98fa8eea1b0b519f4053dc136eb8b7acd7324dc40525f55da07256`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/aws-transit-gateway-vpc-peering-pack/build.mjs
node examples/aws-transit-gateway-vpc-peering-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
