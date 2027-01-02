---
name: external-dns-txt-ownership-and-prefix
description: Stop multi-cluster Kubernetes ExternalDNS controllers from deleting each other's DNS records using unique txt-owner-id values and explicit txt-prefix.
---
# ExternalDNS Ownership Registry Safety

## Ownership Invariants
- Always enable `--registry=txt` with a globally unique `--txt-owner-id=<cluster-name>` and explicit `--txt-prefix=_externaldns.` (so TXT records never collide with CNAMEs at the same hostname!) on every `external-dns` deployment.
- Never share one `--txt-owner-id` across two Kubernetes clusters targeting the same Route53/Cloudflare/Cloud DNS zone—doing so causes both controllers to fight and randomly delete live records.
- Enable `--txt-wildcard-replacement` when managing wildcard Ingress/Gateway hostnames (`*.apps.example.com`).
