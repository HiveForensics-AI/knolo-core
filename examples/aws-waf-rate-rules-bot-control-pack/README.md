# AWS WAF Rate-Based Rules, Count-Mode Rollouts & Scoped Down Statements Knowledge Pack

Edge web-application firewall engineering for AWS WAF Count-mode staging, login/API rate-based rules, false-positive exclusions, and low-cost JSON logging.

## Included Skills
- `aws-waf-count-mode-and-managed-rules` - Count-Mode Rollout Discipline, Managed Rule Exclusions & Size-Restriction Caveats
- `aws-waf-rate-based-and-bot-control` - Path-Scoped Rate-Based Rules, Custom Header Aggregation & Challenge vs Block
- `aws-waf-logging-filters-and-iac` - Filtered WAF Logging to S3/Firehose, Redacting Auth Headers & Terraform WCU Budgets

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 2a8b066b43f3200f3bccdceb03b3fba2d9d3cc0bc1c9840d2ce192e29ed22f2a`)
- Verified `stateRoot`: `sha256-b242a357569d10b8e6a95c741f16ba73f22805a4a730d37543cd748c55db6ff2`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/aws-waf-rate-rules-bot-control-pack/build.mjs
node examples/aws-waf-rate-rules-bot-control-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
