# Scheduling across time zones

Store a recurring event as a local wall-clock time, an IANA zone such as
America/New_York, and a recurrence rule. Resolve each occurrence separately.
Store the resolved UTC instant for each dispatched occurrence and retain the
zone and original local time for audit. A fixed offset cannot describe future
daylight-saving changes.

For a one-off event, ask for a zone and resolve it to an instant before saving.
For an ambiguous local time, require an explicit earlier/later choice. For a
nonexistent local time, ask for a new time or apply a documented gap policy.
