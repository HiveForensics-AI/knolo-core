---
name: provider-scope
description: Check channel and provider identity before grouping events.
---

# provider-scope

A numeric event ID is local to a provider. Start with the channel,
provider name, event ID and version. For example, an Application record
numbered 1001 is insufficient to identify a System bugcheck report.
Use the installed event template for that version to interpret fields.

Bound the review to one device and one transition. Compare the startup
markers and note gaps in retention. A copied line with no provider or
an unbounded list of IDs cannot establish a count or cause.

Example handoff

> Evidence is incomplete. Please check the System provider names and
> the adjacent startup markers locally before grouping the records.

For a reusable search, choose a fixed topic. Keep raw XML, free text,
host names, absolute times and paths outside both the query and bundle.
Redacting a caller identifier does not remove a sensitive query.

Sources
- https://learn.microsoft.com/en-us/windows/win32/wes/eventschema-systempropertiestype-complextype
- https://learn.microsoft.com/en-us/troubleshoot/windows-server/performance/troubleshoot-unexpected-reboots-system-event-logs
