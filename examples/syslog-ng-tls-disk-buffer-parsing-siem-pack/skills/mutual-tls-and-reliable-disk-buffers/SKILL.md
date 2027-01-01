---
name: mutual-tls-and-reliable-disk-buffers
description: Deliver tamper-resistant encrypted logs with zero message loss across SIEM restarts.
---
# Mutual TLS Transport & Reliable Disk-Buffer Persistence

## Operational Guidance
- Configure network()/syslog() destinations with transport(tls), peer-verify(required-trusted), ca-dir, and disk-buffer(reliable(yes) disk-buf-size(2GiB) mem-buf-size(64MiB)).
- Validate config syntax with syslog-ng -s before reloading via syslog-ng-ctl reload so typos never interrupt system logging.
