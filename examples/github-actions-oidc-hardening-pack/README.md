# GitHub Actions OIDC Workload Identity, Action Pinning & Runner Security Knowledge Pack

Apache-2.0 CI/CD security pack for GitHub Actions SHA-pinned workflows, pull_request_target injection prevention, least-privilege GITHUB_TOKEN, and cloud OIDC federation.

## Included Skills
- `gha-sha-pinning-permissions` - GitHub Actions Full-SHA Pinning & Least-Privilege GITHUB_TOKEN
- `gha-pr-target-script-injection` - GitHub Actions PullRequestTargetGuard & Expression Injection Prevention
- `gha-oidc-ephemeral-runners` - GitHub Actions Cloud OIDC Federation & Ephemeral Self-Hosted Runners

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 5441d920b45526d30e1daa42585e2a391e7a621616a0c1f54b7567eb03e22e18`)
- Verified `stateRoot`: `sha256-cadd73d8291a0382634bf2759f66c0d4d9f59b40a7ac033039496e82b5960019`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/github-actions-oidc-hardening-pack/build.mjs
node examples/github-actions-oidc-hardening-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
