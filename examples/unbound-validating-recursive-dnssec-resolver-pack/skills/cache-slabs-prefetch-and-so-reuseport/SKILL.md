---
name: cache-slabs-prefetch-and-so-reuseport
description: Size msg-cache-slabs and rrset-cache-slabs to power-of-two CPU counts for lock-free recursive throughput.
---
# Thread Slabs, Prefetching & SO_REUSEPORT Tuning

## Operational Guidance
- Match msg-cache-slabs, rrset-cache-slabs, infra-cache-slabs, and key-cache-slabs to the nearest power of two of num-threads and allocate rrset-cache-size at 2x msg-cache-size.
- Enable prefetch: yes, prefetch-key: yes, and so-reuseport: yes while setting edns-buffer-size: 1232 to avoid IP fragmentation.
