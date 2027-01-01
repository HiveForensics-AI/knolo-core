# OpenSSH Short-Lived CA Certificates, FIDO2 Hardware Keys, ProxyJump Bastions & Audit Pack

Original Apache-2.0 engineering runbook covering OpenSSH TrustedUserCAKeys/HostCertificate PKI, sk-ed25519 FIDO2 keys, KRL revocation, and sshd_config drop-ins.

## Included Skills
- `short-lived-user-and-host-certificates` - Short-Lived User/Host CA Certificates & KRL Revocation
- `sshd-config-dropins-and-fido2-keys` - sshd_config.d Drop-In Hardening & FIDO2 sk-ed25519
- `proxyjump-bastion-and-session-logging` - Hardened ProxyJump Bastions & Zero Agent Forwarding

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: a762ab6d7cfb1f2f6cab7e3d5a6b1c0a8ea0432b42ab1ce1138e92ecb66933ee`)
- Verified `stateRoot`: `sha256-8557d769c5e78642b3ab534c0679de6b6da0021e62ddd609da4e377299196bd7`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/openssh-ca-certificates-fido2-bastion-hardening-pack/build.mjs
node examples/openssh-ca-certificates-fido2-bastion-hardening-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
