# AWS Route 53 Active-Passive Failover, Calculated Health Checks & DNSSEC/Resolver Hygiene Knowledge Pack

Global DNS reliability engineering for AWS Route 53 failover routing policies, calculated multi-signal health checks, low-TTL cutovers, and DNSSEC KMS signing.

## Included Skills
- `route53-failover-and-calculated-healthchecks` - Calculated Health Checks, EvaluateTargetHealth & Avoiding False Regional Failovers
- `route53-ttl-cutovers-and-alias-records` - Alias Records Over CNAMEs, Pre-Cutover TTL Lowering & Split-Horizon Private Zones
- `route53-dnssec-query-logs-and-lock` - KMS-Backed DNSSEC Signing, Resolver Query Logging & Prevent-Destroy Zone Guards

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: bc3c44adbc63945779921196bf33c9dfe815938b23bb15d6081fe50bf67e9369`)
- Verified `stateRoot`: `sha256-9ba481b04053e1671a1d07bcc94ea5731e27a80d3216291bcdb504e54e4c344a`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/aws-route53-failover-health-checks-pack/build.mjs
node examples/aws-route53-failover-health-checks-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
