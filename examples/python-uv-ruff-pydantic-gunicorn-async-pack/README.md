# Python uv Lockfiles, Ruff/Mypy Gates, Asyncio Event-Loop & Gunicorn Ops Pack

Original Apache-2.0 engineering runbook covering uv frozen lockfile builds, Ruff lint/format, asyncio blocking-call detection, and multi-stage slim Docker images.

## Included Skills
- `uv-frozen-builds-and-static-gates` - Reproducible uv.lock Multi-Stage Builds & Ruff/Mypy Gates
- `asyncio-loop-hygiene-and-worker-sizing` - Asyncio Event-Loop Stall Prevention & Worker Concurrency Limits

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 8022a8a330649ee564a90f00205e447b5cc823d05d05aba92cd96f6730019d9d`)
- Verified `stateRoot`: `sha256-2cb75205586db0212f3eec0ff2c0450a814e47cd9fb1cbc512eb466068d512e3`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/python-uv-ruff-pydantic-gunicorn-async-pack/build.mjs
node examples/python-uv-ruff-pydantic-gunicorn-async-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
