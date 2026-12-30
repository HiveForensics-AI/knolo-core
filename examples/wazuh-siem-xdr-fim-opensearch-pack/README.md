# Wazuh Open-Source SIEM/XDR Agent Hardening, File Integrity Monitoring (FIM) & OpenSearch ILM Knowledge Pack

Original Apache-2.0 engineering runbook covering Wazuh Manager/Indexer/Dashboard HA, noisy-rule tuning, low-overhead FIM directories, and OpenSearch ISM index retention.

## Included Skills
- `agent-enrollment-and-fim-scoping` - Authenticated Agent Enrollment & Low-Noise FIM Scoping
- `custom-decoders-and-alert-level-tuning` - Git-Versioned Custom Rules & Surgical Noise Reduction
- `indexer-ism-retention-and-active-response` - Wazuh Indexer ISM Retention & Safe Active Response

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: bcbd5abfa413e7bbeb1b5ad4ef47a9fef4f998021960ef9a3a8f63d8e9dad998`)
- Verified `stateRoot`: `sha256-37a304a0284b5c72f583a6e22a58cef1220fbad2862de2f8b2b08cc964e9e507`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/wazuh-siem-xdr-fim-opensearch-pack/build.mjs
node examples/wazuh-siem-xdr-fim-opensearch-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
