# SOPS + age Encrypted GitOps Secrets

## Zero Plaintext Secrets in Git
- Encrypt only `data` / `stringData` fields via `.sops.yaml` (`encrypted_regex: '^(data|stringData)$'`) using `age` or cloud KMS keys so Git diffs remain reviewable while secret values stay ciphertext.
- Store the decryption private key in a dedicated namespace-scoped Kubernetes Secret referenced via `spec.decryption.secretRef`, rotate keys periodically via `sops updatekeys`, and add a pre-commit / CI check rejecting unencrypted `kind: Secret` manifests.\n