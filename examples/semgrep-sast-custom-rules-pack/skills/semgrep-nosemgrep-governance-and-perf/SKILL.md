---
name: semgrep-nosemgrep-governance-and-perf
description: Keep Semgrep scans fast and tamper-resistant by requiring rule-specific nosemgrep IDs with CODEOWNERS review and excluding minified/vendor assets.
---
# Suppression Governance & Scan Performance

## Operations
- Require explicit rule IDs on every inline suppression (`// nosemgrep: org.no-raw-sql -- parameterized static table`) and route PRs adding `nosemgrep` comments to AppSec `CODEOWNERS` review—ban bare `// nosemgrep` wildcards.
- Exclude generated code, minified bundles, test snapshots, and `node_modules` in `.semgrepignore` so CI scans finish in <60 seconds.
- Configure `--timeout` and `--max-target-bytes` so giant generated JSON/JS files never hang CI runners.
