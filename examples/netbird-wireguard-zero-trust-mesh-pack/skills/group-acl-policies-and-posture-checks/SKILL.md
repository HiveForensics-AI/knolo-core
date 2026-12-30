---
name: group-acl-policies-and-posture-checks
description: Segment NetBird mesh peers by role groups and enforce OS/version/process posture checks on sensitive policies.
---
# NetBird Zero-Trust Group Policies & Device Posture Checks

## Operational Guidance
- Disable the default all-to-all mesh rule immediately and replace it with directional group policies specifying exact TCP/UDP ports (for example engineers -> prod-bastion:22, ci-runners -> registry:443).
- Attach NetBird posture checks (minimum client version, allowed OS builds, GeoIP/peer network range) to production database and Kubernetes API access policies so outdated laptops lose access automatically.
