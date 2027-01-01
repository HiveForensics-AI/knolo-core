# OpenVPN 2.6 Data Channel Offload (DCO), tls-crypt-v2, Easy-RSA PKI & CCD Routing Pack

Original Apache-2.0 engineering runbook covering OpenVPN 2.6 kernel DCO acceleration, per-client tls-crypt-v2 metadata keys, CRL revocation, and client-config-dir isolation.

## Included Skills
- `dco-kernel-offload-and-aead-ciphers` - OpenVPN 2.6 DCO Kernel Offload & AEAD Ciphers
- `tls-crypt-v2-and-crl-revocation-hygiene` - Per-Client tls-crypt-v2 Keys & CRL Revocation
- `ccd-static-ips-and-firewall-segmentation` - Client-Config-Dir Static IPs & Subnet Isolation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 7c6b87bb464238d63f808d7d14f44a95f2bd4b01335a0e2e9b309b55faac770a`)
- Verified `stateRoot`: `sha256-ab82d98195dccbab46ffd0d4cd2b14cefdc4c770698aa85bdc506425354758fa`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/openvpn-dco-tls-crypt-v2-pki-routing-pack/build.mjs
node examples/openvpn-dco-tls-crypt-v2-pki-routing-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
