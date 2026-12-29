# CISA KEV and BOD 22-01 Remediation SLA Triage

## Rule

Presence in the CISA Known Exploited Vulnerabilities (KEV) catalog overrides CVSS base score prioritization. A CVSS 7.2 vulnerability with active exploitation in KEV outranks an unexploited CVSS 9.8 theoretical flaw during patch scheduling.

## Triage Checklist

1. **KEV Due Date Override**: Read `dueDate` from the KEV record. Under Binding Operational Directive (BOD) 22-01, federal agencies default to 14 days for newly published CVEs (prior-year CVEs often carry shorter or immediate windows), and Emergency Directives can compress timelines to 48-72 hours. Commercial security teams adopting BOD 22-01 should enforce due-date tracking as a hard SLA.
2. **Exposure Tiering**: Classify affected hosts by reachability before ordering patch waves:
   - Tier 0: Internet-facing edge appliances, VPN concentrators, identity providers, and public API gateways. Patch or isolate immediately.
   - Tier 1: Internal production services reachable from corporate endpoints or CI runners. Patch within the KEV due date.
   - Tier 2: Air-gapped or strictly segmented lab assets with verified egress controls. Remediate within SLA or document formal risk acceptance with compensating controls.
3. **EPSS Secondary Signal**: Use Exploit Prediction Scoring System (EPSS) probability only to break ties among non-KEV backlog items or among multiple KEV entries sharing the same due date. Never downgrade a KEV entry because EPSS lags newly disclosed exploitation.
4. **End-of-Life (EOL) Trigger**: If an affected product is end-of-life and will never receive a security fix, BOD 22-01 mandates discontinuing use of the product rather than granting an open-ended SLA extension.
