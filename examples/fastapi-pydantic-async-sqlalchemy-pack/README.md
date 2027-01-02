# FastAPI Async SQLAlchemy Session Lifecycles, Pydantic v2 Validation & Blocking-I/O Guards Knowledge Pack

Production Python API engineering practices for FastAPI async dependency sessions, event-loop non-blocking hygiene, and strict Pydantic v2 boundaries.

## Included Skills
- `fastapi-async-sqlalchemy-session-lifecycle` - AsyncSession Per-Request Lifecycles, expire_on_commit=False & Pool Tuning
- `fastapi-event-loop-blocking-guards` - Preventing Event-Loop Stalls: async def vs def, Shared httpx & AnyIO Offloading
- `fastapi-pydantic-v2-strict-boundaries` - Pydantic v2 Request/Response Models, extra='forbid' & Bounded Payloads

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: ae293511989fedab49ec74b6e9dede7bf0c1ff412f2747ab2294a20b90aabd95`)
- Verified `stateRoot`: `sha256-6673719c0a456a878f76fbf7a483e12584c5735ae9b121a1b8ae70245b958267`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/fastapi-pydantic-async-sqlalchemy-pack/build.mjs
node examples/fastapi-pydantic-async-sqlalchemy-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
