# SeamlessSocketReload & Graceful Backend Draining

## Zero Dropped SYNs During Config Reloads
- Enable `stats socket /run/haproxy/admin.sock mode 600 level admin expose-fd listeners` together with `-x /run/haproxy/admin.sock` (`SeamlessSocketReload`) so the new HAProxy worker inherits live listening FDs directly with zero SYN drops.
- Always run `haproxy -c -f /etc/haproxy/haproxy.cfg` before triggering reload, and set `hard-stop-after` (e.g. `5m`) so old draining workers eventually terminate instead of accumulating indefinitely across deploys.
- Before deploying a backend instance, transition it to `DRAIN` via the Runtime API (`set server bk/srv state drain`) so existing sessions finish while new connections route elsewhere.\n