# OpenSSH Short-Lived Certificates, Bastion ProxyJump & FIDO2 Security Keys Knowledge Pack

Zero-trust SSH access engineering for OpenSSH CA short-lived user/host certificates, ProxyJump bastions, FIDO2 sk-ed25519 keys, and sshd hardening.

## Included Skills
- `openssh-ca-short-lived-certificates` - Short-Lived User/Host Certificates, TrustedUserCAKeys & KRL Revocation
- `openssh-proxyjump-and-no-agent-forwarding` - ProxyJump Bastions vs ForwardAgent Risks & Hardware FIDO2 Keys
- `openssh-sshd-config-hardening-and-audit` - Strict sshd_config Baselines, Modern Ciphers & Pre-Reload sshd -t Checks

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 0669e0d6c98a4cdc9113cb5d172b1cfa5e5f9b72a95177f79c2cb463772d9e60`)
- Verified `stateRoot`: `sha256-cb7ec6d9323c9489d44eace40151b06795ff44b1506ab2e6a914da1ba40a3b9d`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/openssh-certificates-bastion-fido2-pack/build.mjs
node examples/openssh-certificates-bastion-fido2-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
