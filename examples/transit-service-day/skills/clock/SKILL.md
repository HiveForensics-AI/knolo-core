# Keep the operator's service date on overnight departures

An extended hour is a duration on a service clock. Parse the departure into integer seconds. Require minutes and seconds between 00 and 59. Preserve the hour, including 24 or 25. Store the original service date, trip_id, stop_sequence, and offset before you compute a display time. Never take the hour modulo 24 for sorting or for looking up the operating calendar.

For a fixed UTC clock, 24:08:00 on Friday follows 23:58:00 on Friday by ten minutes. It shares a wall time with 00:08:00 on Saturday. They can belong to different trips. Sorting only clock strings would put the second one ahead of Friday's 23:58.

Use the agency timezone for scheduled stop times. A stop's local timezone may differ. Outside this UTC exercise, use local noon of the service date minus twelve elapsed hours as the origin. Adding to local midnight gives a different result across some daylight-saving changes. Preserve missing times as unknown unless a separate interpolation rule applies.

Check the source feed before escalating. Include the service date and the raw offset in the ticket so an operator can reproduce the exact row.
