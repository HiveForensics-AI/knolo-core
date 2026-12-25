---
name: fastapi-pydantic-v2-strict-boundaries
description: Harden FastAPI API contracts using separate input/output Pydantic v2 schemas, extra='forbid', and bounded pagination/string limits.
---
# Strict Pydantic v2 API Contracts

## Validation Hygiene
- Separate request schemas from ORM models and response schemas (`response_model`), setting `model_config = ConfigDict(extra='forbid')` on write payloads so unexpected or mass-assigned fields (like `is_admin`) fail with HTTP 422.
- Bound every list, string, and pagination parameter (`Field(max_length=256)`, `Query(ge=1, le=100)`) to prevent unbounded memory allocation and regex DoS.
- Validate `Settings` once at startup with `pydantic-settings` and wrap secret values in `SecretStr` so config dumps never leak credentials.
