---
name: submit-requirements-and-acl-inheritance
description: Replace legacy Prolog rules with declarative submit-requirements and clean All-Projects inheritance.
---
# Submit Requirements & Project ACL Inheritance

## Operational Guidance
- Define submit-requirements in project.config using native label and submittableIf expressions (such as Verified+1 and Code-Review+2 with no unresolved comments).
- Keep shared group permissions in intermediate parent projects instead of duplicating ACL blocks across hundreds of leaf repositories.
