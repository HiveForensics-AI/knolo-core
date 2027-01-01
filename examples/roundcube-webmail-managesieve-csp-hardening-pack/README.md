# Roundcube Webmail Security Hardening, ManageSieve, Strict CSP, Session DB & Upgrades Pack

Original Apache-2.0 engineering runbook covering Roundcube des_key hygiene, strict Nginx CSP headers, ManageSieve/Enigma plugins, and safe composer-based upgrades.

## Included Skills
- `des-key-csp-and-installer-lockdown` - Session Encryption, Strict CSP & Installer Removal
- `managesieve-and-imaps-tls-verification` - ManageSieve Plugin & Verified IMAPS/Submission Upstream
- `db-maintenance-and-clean-upgrades` - Database Pruning, Plugin Pinning & Safe Upgrades

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 791209c017c7e0c110ece1ef9286ad51203bb746c54e959061454c50910d4f75`)
- Verified `stateRoot`: `sha256-a9f8f672f5dd6aa4eb6e2a5c5da34abc117c517f526e170d01069f945de9cf44`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/roundcube-webmail-managesieve-csp-hardening-pack/build.mjs
node examples/roundcube-webmail-managesieve-csp-hardening-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
