# Cron — the day-of-month and day-of-week rule, and special strings

When both day-of-month and day-of-week are restricted (neither is an
asterisk), the job runs when either one matches, not only when both match.
If one of them is an asterisk, the job runs when the other matches. Five
special strings replace the whole expression in many implementations:
@yearly (0 0 1 1 *), @monthly (0 0 1 * *), @weekly (0 0 * * 0), @daily
(0 0 * * *), and @hourly (0 * * * *). @reboot runs once at startup, not on a
schedule.
