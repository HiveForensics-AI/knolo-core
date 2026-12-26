# Active/Passive Health Checks & Stick-Table Rate Limiting

## Preventing Flapping & Edge Abuse
- Configure explicit `option httpchk`, `http-check expect status 200`, `inter 3s`, `fall 3`, `rise 2`, and `slowstart 30s` so recovering JVMs or cold caches ramp traffic gradually instead of immediately tripping again.
- Pair `stick-table type ipv6 size 200k expire 30s store http_req_rate(10s),conn_cur` with `http-request deny deny_status 429` to shed abusive client bursts at the load balancer before they consume upstream application pools.
- Strip untrusted client `X-Forwarded-For` headers at the edge frontend (`http-request del-header X-Forwarded-For`) before inserting the authoritative `option forwardfor` address.\n