# Apply calendar exceptions before projecting onto a departure board

Select a service_id and a service date. First check calendar.txt for an active weekday within the inclusive start and end dates. If calendar.txt is absent and the feed uses explicit dates only, start with an empty operating set.

Look up calendar_dates.txt on the pair of service_id and service date. Type 1 adds service. Type 2 removes it. An exception for a different service_id on that same date has no effect on this trip. Reject conflicting or duplicate keys in the input to an audit rather than assuming the last row wins.

A Saturday removal for NIGHT does not cancel Friday's NIGHT trip at 24:08:00. To remove the trip from that Saturday board, the operator would have to change its Friday schedule. Verify whether the entire Friday service or just one trip should change before proposing any edit.

Return a decision trace. Record the service_id, date, weekly result, matching exception or none, and final eligibility. A correct display timestamp alone cannot explain a cancellation.
