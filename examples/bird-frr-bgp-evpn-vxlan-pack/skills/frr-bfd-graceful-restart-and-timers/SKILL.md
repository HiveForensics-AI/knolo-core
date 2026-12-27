---
name: frr-bfd-graceful-restart-and-timers
description: Achieve sub-second link convergence in FRR/BIRD without route flapping using BFD, maximum-prefix circuit breakers, and Graceful Restart.
---
# Fast Convergence & Route-Leak Guards

## Convergence & Protection
- Attach BFD profiles (`neighbor <ip> bfd profile fabric`, e.g. `300ms x 3`) to underlay BGP peers for sub-second link-failure convergence instead of waiting 90–180s for default BGP hold timers.
- Set `neighbor <ip> maximum-prefix <limit> 80 restart 5` on every peer so a buggy neighbor advertising a full internet table cannot OOM router RAM.
- Enable BGP Graceful Restart (`bgp graceful-restart`) and test `frr-reload.py` atomic config diffs in staging before touching live spines.
