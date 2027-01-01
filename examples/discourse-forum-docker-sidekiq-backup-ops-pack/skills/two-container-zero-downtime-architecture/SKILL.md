---
name: two-container-zero-downtime-architecture
description: Eliminate 5-10 minute forum outages during Discourse upgrades by splitting data and web_only containers.
---
# Two-Container Data/Web Split for Zero-Downtime Rebuilds

## Operational Guidance
- Separate PostgreSQL and Redis into a data container and run web_only for Rails/Sidekiq so ./launcher bootstrap web_only builds the new image while the live forum keeps serving.
- Tune UNICORN_WORKERS and UNICORN_SIDEKIQS in app.yml based on host RAM (avoiding swap thrash on 2-4GB VPS nodes).
