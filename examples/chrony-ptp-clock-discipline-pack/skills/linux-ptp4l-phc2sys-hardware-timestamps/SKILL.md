---
name: linux-ptp4l-phc2sys-hardware-timestamps
description: Achieve microsecond clock accuracy across trading and consensus nodes using NIC hardware PTP (ptp4l/phc2sys) or cloud /dev/ptp0 refclocks.
---
# Hardware PTP & PHC Clock Sync

## Sub-Millisecond Sync
- Verify NIC hardware timestamping via `ethtool -T eth0` (`SOF_TIMESTAMPING_TX_HARDWARE` / `RX_HARDWARE`) before deploying `ptp4l`, and sync the system clock from the NIC PHC using `phc2sys -a -r` or Chrony `refclock PHC /dev/ptp0 poll 0 dpoll -2 offset 0`.
- On AWS Nitro / GCP instances exposing `/dev/ptp_ena` or `/dev/ptp0`, attach the hardware PHC directly as a Chrony refclock with `lock NMEA`/fallback to link-local NTP.
- Monitor `pmc` (`PORT_DATA_SET`, `CURRENT_DATA_SET`) for `master_offset` drift and grandmaster clock class drops.
