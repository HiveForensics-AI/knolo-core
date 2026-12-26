# Retry and reschedule

Assign a stable occurrence identifier before delivery. A retry should reuse
that identifier so a receiver can deduplicate the same occurrence. Keep the
resolved UTC instant and delivery status together. If a user reschedules an
undelivered occurrence, record the new local time, zone and resolved instant,
and invalidate the old delivery job. Check the current revision before sending.

When time-zone rules change, recompute future unresolved occurrences using the
current zone data. Preserve already delivered instants. Record the rule version
when available and review changes that move an occurrence.
