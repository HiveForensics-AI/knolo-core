---
name: declarative-moved-and-import-refactors
description: Use declarative moved, removed, and import blocks to refactor modules without destroying stateful infrastructure.
---
# Zero-Downtime Module Refactors with Moved & Removed Blocks

## Operational Guidance
- Prefer declarative moved and removed (destroy=false) blocks over imperative tofu state mv/rm so state refactoring is peer-reviewed in Git and repeatable across staging and production.
- Fail CI plans automatically when tofu show -json tfplan reports unexpected delete or replace actions on tagged stateful resources such as databases, KMS keys, and VPCs.
