# Azure Key Vault RBAC Migration, Purge Protection, Soft-Delete & Managed Identity Caching Knowledge Pack

Cloud secrets management for Azure Key Vault RBAC authorization, mandatory purge protection, private endpoints, and SDK secret caching to avoid 429 throttling.

## Included Skills
- `key-vault-rbac-and-purge-protection` - Azure RBAC Over Legacy Access Policies, Mandatory Purge Protection & Soft-Delete
- `key-vault-caching-and-throttling-limits` - In-Process Secret Caching to Prevent 429 Throttling & Versionless Rotation
- `key-vault-private-endpoints-and-audit-logs` - Private Endpoints (Disable Public Access), Diagnostic Audit Logs & Certificate Auto-Renewal

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: c16748031bd521c4222cc563c8707f4861a2cd739d8875597f758374a45e4d30`)
- Verified `stateRoot`: `sha256-63b86c46b37fdf0a74b132b3a72a5005598d0e0f31f050eabffff89c860674c8`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/azure-key-vault-rbac-soft-delete-pack/build.mjs
node examples/azure-key-vault-rbac-soft-delete-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
