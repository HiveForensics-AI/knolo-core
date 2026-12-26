---
name: rclone-throttling-retries-and-multipart
description: Keep large rclone transfers stable without triggering 429 API bans or saturating office/VPC links using --bwlimit, --tpslimit, and tuned --transfers.
---
# Throttling & Unattended Operations

## Performance & Stability
- Bound network and API pressure with `--bwlimit 50M` (or scheduled `--bwlimit "08:00,10M 22:00,off"`), `--tpslimit 10`, and tuned `--transfers` / `--checkers` so cloud providers do not throttle with HTTP 429/503.
- Set `--s3-chunk-size 64M` when uploading multi-gigabyte archives to stay well below S3's 10,000-part multipart upload limit.
- Log unattended cron jobs with `--stats=1m --log-file=... --log-level=INFO` and exit-code alerting (`0` success, non-zero retry/page).
