# Outlier Detection and Panic Threshold Interactions

Outlier detection passively ejects unhealthy upstream endpoints based on live traffic errors so bad hosts stop receiving requests before active health checks notice.

## Configuring safe passive ejection

- Start with `consecutive_5xx` (or `consecutive_gateway_failure` when separating `502`/`503`/`504` from application `500`s) plus `consecutive_local_origin_failure` (`split_external_local_origin_errors: true`) to catch broken local TCP/reset hosts fast.
- Tune `base_ejection_time` (for example `30s`) with exponential backoff across repeated ejections, and ALWAYS cap `max_ejection_percent` (for example `30%`–`50%`) so a global bad request cannot eject an entire cluster simultaneously.

## Avoiding the panic threshold cliff

- Envoy's default `healthy_panic_threshold` is `50%`: if healthy endpoints drop below 50% of total cluster hosts, Envoy enters panic mode and routes traffic to ALL hosts including ejected/unhealthy ones!
- Keep `max_ejection_percent` strictly below `100% - healthy_panic_threshold` (for example `max_ejection_percent: 40` with default `50%` panic threshold) OR lower `healthy_panic_threshold` intentionally when partial availability is preferable to hammering dead nodes.
