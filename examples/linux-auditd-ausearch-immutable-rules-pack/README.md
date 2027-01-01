# Linux auditd Kernel Auditing, Syscall Rules, Immutable Flag (-e 2) & ausearch Forensics Pack

Original Apache-2.0 engineering runbook covering Linux auditd rule compilation with augenrules, buffer sizing, execve/privilege monitoring, and tamper-resistant immutable mode.

## Included Skills
- `augenrules-syscall-and-execve-coverage` - augenrules Syscall Monitoring & Execve Coverage
- `backlog-limit-and-immutable-mode-safety` - Backlog Sizing & Immutable Mode (-e 2) Safety
- `ausearch-aureport-and-audisp-forwarding` - ausearch/aureport Triage & Remote Log Forwarding

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 774a6fcd9639435ee3a4695cd260a4e49ef3705d3636f45015649302c0d1d486`)
- Verified `stateRoot`: `sha256-5de01d115dd052ea8bb476ade11246f36fc1cc1df8a8acf1dc28e13e0b45ea4b`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/linux-auditd-ausearch-immutable-rules-pack/build.mjs
node examples/linux-auditd-ausearch-immutable-rules-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
