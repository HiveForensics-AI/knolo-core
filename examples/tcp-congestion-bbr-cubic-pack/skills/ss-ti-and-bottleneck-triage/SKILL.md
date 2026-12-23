# Diagnosing Live TCP Flows with `ss -ti`

Before changing sysctls, inspect live socket telemetry (`ss -ti state established '( dport = :443 or sport = :443 )'`) to identify which constraint is actually throttling the connection.

## High-signal fields in `ss -ti`

- `cubic` / `bbr`: confirms active congestion control module on the live flow.
- `cwnd:N` vs `unacked:M`: if `unacked` stays near `cwnd`, the flow is **congestion-window limited** (check `retrans`, `lost`, `rtt`, `pacing_rate`, `bbr:(bw:...,mrtt:...)`).
- `send ...` / `rcv_space` / `busy` / `rwnd_limited`: high `rwnd_limited` time means the **remote receiver's** receive window (`tcp_rmem` or slow application reads) is throttling the sender — tuning sender `tcp_wmem` won't help!
- `sndbuf_limited`: high `sndbuf_limited` time means the **local sender's** `tcp_wmem` cap is too small for the path BDP!
- `app_limited`: the sender application itself is not feeding data into the socket fast enough (check disk/DB/CPU upstream before blaming TCP).
