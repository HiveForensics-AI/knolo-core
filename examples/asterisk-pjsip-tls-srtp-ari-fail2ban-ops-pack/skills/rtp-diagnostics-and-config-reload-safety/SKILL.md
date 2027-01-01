---
name: rtp-diagnostics-and-config-reload-safety
description: Diagnose one-way audio cleanly and reload dialplans without dropping active calls.
---
# RTP Port Hygiene, PJSIP Logging & Safe Reloads

## Operational Guidance
- Align rtp.conf rtpstart/rtpend with firewall rules and set external_media_address and external_signaling_address explicitly on NATed cloud PBX hosts.
- Use asterisk -rx 'pjsip show endpoints' and 'core reload' / 'dialplan reload' rather than full service restarts during live business hours.
