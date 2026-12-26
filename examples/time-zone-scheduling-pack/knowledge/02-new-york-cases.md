# New York daylight-saving examples

On 2026-03-08, the local clock in America/New_York skips from 01:59:59 to
03:00:00. The local time 02:30 does not occur that day. Reject it for a
one-off booking unless the requester explicitly chooses a different time.

On 2026-11-01, 01:30 occurs twice in America/New_York. The earlier instant
is 2026-11-01T05:30:00Z (UTC-04:00). The later instant is
2026-11-01T06:30:00Z (UTC-05:00). Preserve the chosen instant in the booking.
