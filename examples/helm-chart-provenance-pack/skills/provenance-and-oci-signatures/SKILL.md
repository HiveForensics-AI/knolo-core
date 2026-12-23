# Verifying Chart Provenance (`.prov` and OCI Cosign Signatures)

Unsigned Helm charts can inject arbitrary Kubernetes `ClusterRoleBinding`, `DaemonSet`, or privileged `hostPath` pods directly into your cluster during `helm upgrade`.

## Verification workflows

- Classic Helm provenance (`helm package --sign --key ...` producing `<chart>.tgz.prov` clearsigned PGP files): verify strictly with `helm verify --keyring <trusted.gpg> <chart>.tgz` or pass `--verify --keyring <trusted.gpg>` directly to `helm pull` / `helm install` / `helm upgrade`.
- Note that classic `.prov` files do NOT travel naturally as OCI referrer artifacts unless bundled separately; for OCI-hosted charts, sign the chart's OCI manifest **digest** with `cosign sign registry.example.com/charts/service@sha256:...` and enforce `cosign verify` (verifying exact issuer/identity or KMS public key) in your CI/CD promotion gate and Flux `OCIRepository` `verify` spec!
- Never disable TLS (`--insecure-skip-tls-verify`) or pull charts over plain HTTP in production pipelines.
