# Cron (Vixie/Unix) — five fields and their meaning

A standard cron expression has five whitespace-separated fields: minute
(0-59), hour (0-23), day of month (1-31), month (1-12), and day of week
(0-7, where both 0 and 7 mean Sunday). An asterisk means every value. A
comma lists values (1,15). A hyphen gives a range (9-17). A slash gives a
step (asterisk-slash-5 or 0-30/10). A three-letter name may replace the
month (JAN-DEC) or day (SUN-SAT) in some implementations.
