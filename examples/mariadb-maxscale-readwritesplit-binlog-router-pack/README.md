# MariaDB MaxScale Database Proxy, Read/Write Split, Automatic Failover & Binlog Router Pack

Original Apache-2.0 engineering runbook covering MaxScale mariadbmon failover, readwritesplit causal reads, TLS termination, and maxctrl operational runbooks.

## Included Skills
- `readwritesplit-and-causal-reads` - Read/Write Splitting & Causal Read Consistency
- `mariadbmon-auto-failover-and-cooperative-ha` - mariadbmon Automatic Failover & Cooperative Monitoring
- `maxctrl-and-tls-rest-api-hardening` - maxctrl Operations, Client TLS & REST API Hardening

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 4351b35106f48d7b2395172963871563885e0c7886fd8bdaeb6e7f1287cc6cd5`)
- Verified `stateRoot`: `sha256-975801b0b46c1dde2960a11925302a5d5391c0d1284b082766d4ab3f160d3201`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/mariadb-maxscale-readwritesplit-binlog-router-pack/build.mjs
node examples/mariadb-maxscale-readwritesplit-binlog-router-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
