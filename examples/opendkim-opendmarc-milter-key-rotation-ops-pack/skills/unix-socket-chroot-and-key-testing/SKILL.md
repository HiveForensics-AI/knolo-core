---
name: unix-socket-chroot-and-key-testing
description: Prevent milter socket permission failures and verify DNS TXT keys automatically.
---
# Postfix Chroot Socket Permissions & opendkim-testkey

## Operational Guidance
- Place milter Unix sockets inside /var/spool/postfix/opendkim with 0750 opendkim:postfix ownership (or bind 127.0.0.1 loopback TCP) and run opendkim-testkey -d domain -s selector -vvv after every DNS edit.
- Alert on milter tempfail spikes in mail.log so a crashed milter daemon never silently stalls inbound delivery.
