# Rspamd High-Speed Spam Filter, DKIM/ARC Signing, Redis Bayes & Greylisting Pack

Original Apache-2.0 engineering runbook covering Rspamd proxy-worker milter integration, centralized DKIM/ARC key signing, Redis-backed Bayesian classifiers, and metric tuning.

## Included Skills
- `dkim-arc-signing-and-key-rotation` - DKIM/ARC Signing & Selector Key Rotation
- `redis-bayes-and-greylisting-persistence` - Redis-Backed Bayes Classifier & Neural/Greylist State
- `symbol-scores-and-worker-controller-security` - Metric Score Calibration & Controller Isolation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: d5408b45950c92ab849781b37383b82f2027f9d8617804b6842909ef064079bf`)
- Verified `stateRoot`: `sha256-f580b48a45801e942ce2d060645af0ebb9d1db29a7d9d77768a60804fc4dad1e`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/rspamd-dkim-arc-redis-bayes-spam-filter-pack/build.mjs
node examples/rspamd-dkim-arc-redis-bayes-spam-filter-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
