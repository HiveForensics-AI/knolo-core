---
name: uv-frozen-builds-and-static-gates
description: Build tiny deterministic Python containers with zero dependency drift.
---
# Reproducible uv.lock Multi-Stage Builds & Ruff/Mypy Gates

## Operational Guidance
- Pin Python dependencies with uv.lock and install via uv sync --frozen --no-dev in multi-stage Dockerfiles copying only the clean virtualenv into a non-root runtime image.
- Gate PRs with ruff check, ruff format --check, and mypy/pyright strict type checks on core domain modules.
