# Clock Skew, Ticket Lifetimes, and UDP Fragmentation

Kerberos embeds encrypted timestamps inside authenticators to block replay attacks, enforcing a strict default clock-skew tolerance of **300 seconds (5 minutes)**.

## Time and transport troubleshooting

- `KRB_AP_ERR_SKEW` (`Clock skew too great`): check UTC timestamps across client, application server, and KDC (`chronyc tracking`); note that timezones do NOT cause skew — only UTC offset drift does.
- Large Active Directory PAC (Privilege Attribute Certificate) buffers for users belonging to dozens of AD security groups routinely exceed the 1,400-byte UDP MTU limit, triggering `KRB_ERR_RESPONSE_TOO_BIG`! Always set `udp_preference_limit = 1` in `/etc/krb5.conf` to force TCP port 88 and avoid UDP fragmentation drops across VPNs and firewalls.
- For HTTP SPNEGO behind reverse proxies (NGINX, Envoy, IIS, Apache), raise maximum HTTP header size buffers (`large_client_header_buffers 4 32k;`) because AD Kerberos `Authorization: Negotiate <base64>` headers frequently exceed 8–16 KiB!
