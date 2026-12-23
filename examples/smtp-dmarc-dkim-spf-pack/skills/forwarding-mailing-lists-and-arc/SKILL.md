# Forwarding, Mailing Lists, ARC, and Transport Security (`MTA-STS`)

Even perfectly configured SPF + DKIM encounters real-world mail forwarding hops that break naive checks.

## How indirect mail flows interact with authentication

- **Simple forwarding**: changes the connecting SMTP IP address, breaking SPF immediately! That is why **DKIM alignment** (which survives IP changes as long as headers and body remain intact) is essential for reaching `p=reject` safely.
- **Mailing lists**: modifying the `Subject:` tag (`[list]`) or appending an unsubscribe footer breaks DKIM too! Modern list managers either rewrite `From:` via DMARC mitigation (`via list`) or add **ARC (Authenticated Received Chain, RFC 8617)** headers (`ARC-Seal`, `ARC-Message-Signature`, `ARC-Authentication-Results`) so trusted downstream receivers can verify original ingress authentication prior to list modification.
- Complement SPF/DKIM/DMARC (sender authentication) with **MTA-STS** (RFC 8461) + **TLS-RPT** (or DANE TLSA with DNSSEC) to prevent passive/active SMTP `STARTTLS` downgrade attacks on the wire!
