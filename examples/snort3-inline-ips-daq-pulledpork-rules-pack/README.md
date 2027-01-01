# Snort 3 Multi-Threaded Inline IPS, LibDAQ AF_PACKET, Lua Policy & PulledPork Rules Pack

Original Apache-2.0 engineering runbook covering Snort 3 Lua configuration, AF_PACKET inline DAQ bridging, PulledPork 3 rule automation, and alert_json SIEM pipelines.

## Included Skills
- `lua-config-and-multi-threaded-daq` - Snort 3 Lua Config & Multi-Threaded LibDAQ
- `pulledpork3-rules-and-suppress-tuning` - PulledPork 3 Ruleset Automation & Noise Suppression
- `alert-json-logging-and-fail-open-safety` - Structured alert_json Output & Inline Fail-Open Safety

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 98bd4c86f9549089c374179f5275f712ef72f9d82e77968505519571406ea9e5`)
- Verified `stateRoot`: `sha256-2fe21aea71976bdaee267bdd963dc93d710f926b40232e0f0773e61dc3b160c6`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/snort3-inline-ips-daq-pulledpork-rules-pack/build.mjs
node examples/snort3-inline-ips-daq-pulledpork-rules-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
