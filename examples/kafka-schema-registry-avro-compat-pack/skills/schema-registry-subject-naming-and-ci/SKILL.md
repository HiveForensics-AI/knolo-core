---
name: schema-registry-subject-naming-and-ci
description: Govern multi-event Kafka topics and disable production auto-registration by choosing explicit Subject Naming Strategies and registering schemas in CI.
---
# Subject Naming Strategies & CI Governance

## Registration Discipline
- Use `TopicNameStrategy` (`<topic>-value`) for single-schema topics, and switch intentionally to `TopicRecordNameStrategy` (`<topic>-<fqdn.Record>`) only when an ordered domain topic carries multiple event types.
- Disable `auto.register.schemas=false` and enable `use.latest.version=true` on production producers so buggy app code cannot silently register breaking or mistyped schema versions at runtime.
- Run compatibility checks in PR CI against the staging/prod Schema Registry before merging contract changes.
