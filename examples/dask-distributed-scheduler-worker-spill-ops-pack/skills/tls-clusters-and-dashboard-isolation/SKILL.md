---
name: tls-clusters-and-dashboard-isolation
description: Lock down Dask Scheduler/Worker TCP ports and expose the Bokeh dashboard safely.
---
# mTLS Cluster Security & Dashboard Reverse Proxy

## Operational Guidance
- Enable mutual TLS (distributed.security) across Scheduler, Workers, and Clients on shared networks since Dask executes arbitrary pickled callables.
- Bind the Dask Bokeh dashboard strictly behind an authenticated proxy or SSH tunnel and monitor task stream, memory unmanaged bytes, and spill rates.
