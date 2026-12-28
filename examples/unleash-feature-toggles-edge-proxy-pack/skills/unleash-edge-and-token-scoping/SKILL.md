---
name: unleash-edge-and-token-scoping
description: Front frontend and backend SDKs with Unleash Edge and scope API tokens per project and environment.
---
# Unleash Edge Proxy Scaling, Environment Tokens & Bootstrap Files

## Edge Resilience & Least Privilege
- Place `unleash` Edge in front of the central Unleash server so browser/mobile clients and microservices evaluate toggles locally in sub-millisecond memory without exposing client API tokens or overloading Postgres.
- Scope Frontend and Backend API tokens strictly to a single `environment` and project list, and ship a static JSON bootstrap fallback file for cold-start resilience.
