# SRE Incident Command, Blameless Postmortems & On-Call Alert Hygiene Knowledge Pack

Original Apache-2.0 engineering runbook covering Incident Commander role separation, multi-window SLO burn-rate alerting, communication cadences, and corrective action tracking.

## Included Skills
- `incident-command-roles-and-triage` - Incident Commander (IC), Comms Lead & Mitigation-First Triage
- `multi-window-burn-rate-alerting` - Multi-Window Multi-Burn-Rate SLO Alerts & Fatigue Reduction
- `blameless-postmortem-and-followups` - Blameless Postmortems, Contributing Factors & Priority Action Items

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 1317eadb486af19fe3d41b7ceb44592a1d1335803444ecd63f5c6a2f703098ce`)
- Verified `stateRoot`: `sha256-74ade057e8a21b2f6a778de112885772110f7cf139998a3594f3179b3709e79a`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/incident-response-postmortem-slo-runbook-pack/build.mjs
node examples/incident-response-postmortem-slo-runbook-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
