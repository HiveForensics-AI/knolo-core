---
name: cypress-retries-artifacts-and-flake-triage
description: Configure Cypress CI retries responsibly without masking real bugs by capturing failure screenshots/videos and tracking flake rates.
---
# CI Retries & Flake Governance

## CI Configuration
- Configure `retries: { runMode: 2, openMode: 0 }` so local development exposes flakes immediately while CI tolerates transient network blips.
- Delete recorded MP4 videos on passing specs (keep screenshots and videos strictly for failing runs) to save CI storage and upload time.
- Track tests that pass only on retry as **flaky** and quarantine or fix any spec whose retry rate exceeds 2% over a week.
