---
name: key-rotation-and-updatekeys-hygiene
description: Rotate SOPS data keys with sops -r and sync new recipients across repositories via sops updatekeys.
---
# Recipient Offboarding via updatekeys & Data-Key Rotation

## Operational Guidance
- Whenever adding or removing an engineer's age key or KMS ARN in .sops.yaml, run sops updatekeys across matching files and rotate both the underlying credentials and SOPS data key (sops -r) if a recipient left the team.
- Enforce a CI verification check confirming every secret file under secrets/ carries a valid sops metadata block and zero unencrypted plaintext values before merge.
