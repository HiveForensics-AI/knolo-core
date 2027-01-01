---
name: symbol-scores-and-worker-controller-security
description: Avoid false-positive rejections and lock down the Rspamd web controller API.
---
# Metric Score Calibration & Controller Isolation

## Operational Guidance
- Tune add_header, greylist, and reject thresholds in local.d/actions.conf after inspecting real ham/spam symbol histograms rather than blindly lowering reject scores.
- Bind worker-controller.inc strictly to 127.0.0.1:11334 with an rspamadm pw PBKDF2 password hash and proxy administrative UI access over authenticated HTTPS.
