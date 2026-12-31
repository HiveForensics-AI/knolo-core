---
name: detection-only-rollout-and-anomaly-thresholds
description: Deploy ModSecurity v3 in DetectionOnly mode first and calibrate OWASP CRS anomaly score thresholds from real traffic.
---
# Staged DetectionOnly Rollout & Anomaly Score Calibration

## Operational Guidance
- Start with SecRuleEngine DetectionOnly and OWASP CRS Paranoia Level 1 on production traffic, sampling audit logs for 7-14 days before switching SecRuleEngine On with an inbound anomaly threshold (typically 5-10).
- Keep SecRequestBodyLimit and SecRequestBodyNoFilesLimit bounded (with SecRequestBodyLimitAction Reject) so oversized multipart payloads cannot exhaust NGINX/Envoy worker memory.
