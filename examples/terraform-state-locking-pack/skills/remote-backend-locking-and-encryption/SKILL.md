# Remote State Locking, Versioning, and Encryption

Local `terraform.tfstate` files committed to Git or shared on laptops cause concurrent write corruption and leak plaintext provider credentials.

## Mandatory backend safeguards

- Store state strictly in a remote backend supporting atomic locking AND object versioning (for example S3 with native `use_lockfile = true` or DynamoDB lock table + S3 versioning + KMS encryption, GCS with object versioning, or Azure Blob leases).
- Enable server-side encryption at rest (KMS/CMEK) and strict least-privilege IAM policies scoped per environment/workspace; remember that Terraform state stores computed attributes (database passwords, private keys, tokens) in PLAINTEXT JSON even when marked `sensitive = true` in HCL!
- On OpenTofu 1.7+, enable client-side state and plan file encryption (`encryption {}` block with KMS/PBKDF2 key provider) so even storage-bucket readers cannot inspect plaintext state secrets.

## Blast-radius segmentation

- Split monolithic state files by environment and failure domain (networking/DNS, shared data stores, stateless services) so a misconfigured `apply` or lock contention in an app tier never blocks or endangers production databases.
