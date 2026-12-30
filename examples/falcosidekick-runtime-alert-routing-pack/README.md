# Falcosidekick Runtime Security Alert Fanout, Priority Routing & Deduplication Pipelines Knowledge Pack

Original Apache-2.0 engineering runbook covering Falcosidekick priority-tiered routing (Slack/PagerDuty/Loki/OTel), TLS mutual auth, Prometheus metrics, and Kubeless/Fission response.

## Included Skills
- `priority-tiered-sink-routing` - Priority-Tiered Routing & Alert-Fatigue Prevention
- `tls-auth-and-ha-buffering` - mTLS Alert Transport & Redundant Delivery Resilience
- `automated-response-guardrails` - Safe Automated Response & Namespace Quarantine Guardrails

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 375c1c808e122b28f71044247bf35bf69bf7c07d35cd2ebd3655114561f3d9aa`)
- Verified `stateRoot`: `sha256-2f6a8b20bacd384da39f9d7bfbe45693ebde4db485b8185b7c199db7fe31d50d`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/falcosidekick-runtime-alert-routing-pack/build.mjs
node examples/falcosidekick-runtime-alert-routing-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
