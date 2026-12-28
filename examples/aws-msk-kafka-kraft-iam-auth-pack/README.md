# AWS MSK KRaft Provisioned vs Serverless, IAM Auth & Storage Auto-Scaling Knowledge Pack

Managed Kafka engineering on AWS MSK covering KRaft migration, IAM SASL/OAUTHBEARER auth, EBS storage auto-scaling, and Cruise Control partition rebalancing.

## Included Skills
- `msk-iam-auth-and-kraft-selection` - MSK IAM SASL/OAUTHBEARER Over Static SCRAM, KRaft Mode & Multi-AZ Brokers
- `msk-storage-autoscaling-and-disk-alerts` - EBS Storage Auto-Scaling Ceiling, 6-Hour Cooldown Trap & Broker Disk Paging
- `msk-cruise-control-and-upgrades` - Intelligent Rebalancing / Cruise Control, Rolling Broker Upgrades & Client Timeouts

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 0927a0752aed38d2bffd205c6692eb670f312448a8a25af9c41928d67cb1acbc`)
- Verified `stateRoot`: `sha256-fc92b105248fac75051e8741f5e1590996f42bb7adc1b48d8ef5707fceccd971`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/aws-msk-kafka-kraft-iam-auth-pack/build.mjs
node examples/aws-msk-kafka-kraft-iam-auth-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
