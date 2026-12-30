# Suricata High-Speed IDS/IPS AF_PACKET Capture, Emerging Threats Rules & Eve JSON SIEM Pipelines Knowledge Pack

Original Apache-2.0 engineering runbook covering Suricata AF_PACKET worker pinning, suricata-update rule hygiene, HOME_NET/EXTERNAL_NET scoping, and eve.json log rotation.

## Included Skills
- `af-packet-cpu-pinning-and-nic-offloads` - AF_PACKET Zero-Copy Capture, CPU Pinning & NIC Offload Hygiene
- `home-net-vars-and-suricata-update` - Accurate Address-Group Scoping & Declarative suricata-update
- `eve-json-filtering-and-ids-before-ips` - IDS-Before-IPS Validation & Lean eve.json SIEM Pipelines

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: fe1a8752b965bfda97733eec03dc2494174e03711f54bb9532d48516aa4dd810`)
- Verified `stateRoot`: `sha256-a2197328e57c5f80faba4dff4a0611ff0bacd8ff08214bc31ffd3cd7c27e9564`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/suricata-ids-ips-af-packet-rules-pack/build.mjs
node examples/suricata-ids-ips-af-packet-rules-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
