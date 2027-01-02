---
name: fastapi-async-sqlalchemy-session-lifecycle
description: Prevent MissingGreenlet crashes and connection leaks in FastAPI by scoping AsyncSession per request with explicit eager loading and pool_pre_ping.
---
# FastAPI Async SQLAlchemy Session Discipline

## Database Lifecycle Rules
- Configure `async_sessionmaker(engine, expire_on_commit=False)` in `fastapi` apps and yield a fresh `AsyncSession` per request via `Depends`, explicitly rolling back on unhandled exceptions.
- Never rely on implicit lazy attribute loading on async ORM models (which raises `MissingGreenlet`); always load relationships explicitly via `selectinload` or `joinedload`.
- Set `pool_size`, `max_overflow`, `pool_timeout`, and `pool_pre_ping=True` on `create_async_engine`, and dispose the engine cleanly inside the FastAPI `lifespan` context manager.
