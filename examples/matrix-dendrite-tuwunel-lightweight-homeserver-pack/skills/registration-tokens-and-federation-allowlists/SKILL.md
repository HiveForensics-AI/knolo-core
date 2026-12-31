---
name: registration-tokens-and-federation-allowlists
description: Lock down private Matrix homeservers with registration tokens, federation domain controls, and media size caps.
---
# Registration Token Lockdown & Federation Media Controls

## Operational Guidance
- Keep allow_registration = false (or require single-use registration_token values) and set explicit max_request_size plus remote media cache pruning so public federated rooms cannot fill server disks.
- For internal team deployments, restrict federation via allow_federation = false or an explicit trusted server allowlist while serving valid /.well-known/matrix/client and /server JSON.
