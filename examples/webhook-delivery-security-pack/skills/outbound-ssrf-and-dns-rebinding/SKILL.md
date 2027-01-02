---
name: outbound-ssrf-and-dns-rebinding
description: Block SSRF, internal IP literals, IPv6 forms of IPv4 addresses, redirects, and DNS rebinding in outbound webhook dispatchers.
---

# Outbound Webhook SSRF and DNS Rebinding Defense

## Hazard

If tenants can register a webhook URL, they can point your dispatcher at cloud
metadata (`169.254.169.254`), loopback admin ports or internal services.
Checking the hostname once before `fetch()` isn't enough: DNS rebinding can
answer with a public address first and `127.0.0.1` next, and a `302` can lead to
an internal host.

A check inside a custom `lookup` isn't enough either. Node.js does not call
`lookup` when the host already is an IP address, so `https://127.0.0.1/` and
`https://[::1]/` connect without ever reaching it. Check both places.

## Rules

1. Allow only `https:`, without `username:password@`, and only port 443 unless
   another port is explicitly permitted.
2. Parse the URL first, then check `url.hostname`. `new URL()` turns
   `https://0x7f000001/`, `https://2130706433/` and `https://0177.0.0.1/` into
   `127.0.0.1`, so a pattern on the original text misses them.
3. For IPv6, allow global unicast (`2000::/3`) and deny the special ranges inside
   it. A list of bad ranges is easy to leave incomplete: `::ffff:7f00:1`,
   `::7f00:1` and `64:ff9b::a9fe:a9fe` (NAT64) all carry an IPv4 address.
4. For IPv4, deny every special-purpose range, not only the private ones.
5. Check every address the name resolves to, and connect to those same
   addresses, so that a second DNS answer can't change the target.
6. Don't follow redirects, or run the whole policy again on each `Location` with a
   strict hop limit. `https.request` never follows them. `fetch` does by default.
7. Keep a network rule as a second layer: a dispatcher that can't route to
   internal services survives a mistake in this code.

## Address policy

```js
import { BlockList, isIP } from 'node:net';

const denied = new BlockList();
for (const range of [
  '0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16',
  '172.16.0.0/12', '192.0.0.0/24', '192.0.2.0/24', '192.88.99.0/24',
  '192.168.0.0/16', '198.18.0.0/15', '198.51.100.0/24', '203.0.113.0/24',
  '224.0.0.0/4', '240.0.0.0/4',
  '168.63.129.16/32', // Azure's platform service, on a public address
  // Inside 2000::/3: protocol use, Teredo, documentation and 6to4
  '2001::/23', '2001:db8::/32', '2002::/16', '3fff::/20',
]) {
  const [address, prefix] = range.split('/');
  denied.addSubnet(address, Number(prefix), isIP(address) === 6 ? 'ipv6' : 'ipv4');
}
const global6 = new BlockList();
global6.addSubnet('2000::', 3, 'ipv6');

export function isPublicAddress(address) {
  if (isIP(address) === 4) return !denied.check(address, 'ipv4');
  if (isIP(address) !== 6 || address.includes('%')) return false;
  return global6.check(address, 'ipv6') && !denied.check(address, 'ipv6');
}
```

Add your own public ranges, and your NAT64 prefix if it is not `64:ff9b::/96`.

## Dispatcher

```js
import { lookup } from 'node:dns';
import https from 'node:https';
import { isIP } from 'node:net';

// Uses isPublicAddress from the address policy.
export function publicLookup(hostname, options, callback) {
  lookup(hostname, { ...options, all: true }, (error, found) => {
    if (error) return callback(error);
    if (!found.length || !found.every(({ address }) => isPublicAddress(address))) {
      return callback(new Error('Webhook host is not public'));
    }
    if (options.all) return callback(null, found);
    callback(null, found[0].address, found[0].family);
  });
}

export function openWebhook(target, headers = {}) {
  const url = new URL(target);
  if (url.protocol !== 'https:' || url.username || url.password || url.port) {
    throw new Error('Webhook URL is not allowed');
  }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  // lookup is not called for these.
  if (isIP(host) && !isPublicAddress(host)) {
    throw new Error('Webhook host is not public');
  }
  // agent: false opens a new connection instead of reusing an unchecked one.
  return https.request(url, { method: 'POST', headers, lookup: publicLookup, agent: false });
}
```

The caller still sets timeouts, handles `error` and limits the response it reads.

## Checklist

- [ ] Scheme and port restricted, and no `user:pass@` in the URL.
- [ ] IP-literal hosts are checked before connecting, because `lookup` is skipped.
- [ ] Every resolved address is checked in the `lookup` the socket uses.
- [ ] IPv6 is an allow list; NAT64, 6to4, IPv4-mapped and IPv4-compatible forms fail.
- [ ] Redirects are off, or each hop passes the whole policy.
