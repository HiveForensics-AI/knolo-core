---
name: graphql-saved-queries-and-celery-scaling
description: Use Nautobot Saved GraphQL Queries for fast Ansible/Nornir inventory fetches and scale Celery workers cleanly.
---
# Saved GraphQL Inventory Queries & Celery Worker Isolation

## Operational Guidance
- Replace chatty multi-page REST loops in Ansible/Nornir pipelines with single Nautobot Saved GraphQL Queries fetching exact device, interface, IP, and BGP attributes in one HTTP round-trip.
- Separate Nautobot Celery beat, default worker, and dedicated SSoT/Golden-Config worker queues over PostgreSQL + Redis so long network backup jobs never delay API webhook jobs.
