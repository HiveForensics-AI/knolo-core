---
name: pulledpork3-rules-and-suppress-tuning
description: Automate Talos/community rule updates while tracking local sid drops and threshold suppressions.
---
# PulledPork 3 Ruleset Automation & Noise Suppression

## Operational Guidance
- Separate custom local.rules and threshold suppressions from PulledPork-managed snort.rules so scheduled rule pulls never clobber site exceptions.
- Stage new drop policies in alert mode first and review alert_json top-talker SIDs before flipping high-volume signatures to inline block.
