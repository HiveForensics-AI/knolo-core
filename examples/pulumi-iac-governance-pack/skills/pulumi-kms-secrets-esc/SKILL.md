# Pulumi KMS Secrets Providers & Ephemeral OIDC Credentials

## Operational Rules
- Initialize production stacks with a cloud KMS secrets provider (`awskms://`, `gcpkms://`, `azurekeyvault://`, or HashiCorp Vault) instead of shared passphrases so key access is audited through IAM.
- Wrap sensitive outputs and inputs with `pulumi.secret(...)` or `additionalSecretOutputs` so API keys and database passwords stay encrypted in state and masked in CI logs.
- Authenticate CI runners to cloud providers using short-lived OIDC federation (GitHub Actions OIDC or Pulumi ESC) rather than long-lived static access keys.
- Never embed raw plaintext credentials inside `Pulumi.<stack>.yaml` without `pulumi config set --secret`.

## Verification Checklist
- Inspect `Pulumi.<stack>.yaml` and verify every sensitive key uses a `secure:` ciphertext block.
- Confirm `pulumi stack output --show-secrets` is restricted to authorized break-glass roles.\n