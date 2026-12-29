# Reading Pressure Stall Information (`PSI`: `some` vs `full`)

Traditional CPU% and RAM% gauges cannot tell you whether a workload is actually stalling waiting on kernel resources. cgroup v2 exposes exact stall ratios directly via `cpu.pressure`, `memory.pressure`, and `io.pressure`.

## Exact meaning of `some` and `full`

- `some avg10=X avg60=Y avg300=Z total=T`: percentage of wall time in which **at least one** runnable task in the cgroup was stalled waiting for CPU, memory reclaim/refault, or block I/O.
- `full avg10=X avg60=Y avg300=Z total=T`: percentage of wall time in which **ALL** non-idle tasks in the cgroup were simultaneously stalled (total dead-stop unproductive time!).
- Actionable alerting thresholds:
  - `memory.pressure` `full avg10 > 5%–10%` signals imminent thrashing / OOM death spiral well before `oom_kill` fires!
  - `io.pressure` `full avg60 > 20%` exposes storage saturation or noisy-neighbor disk stalls invisible to CPU gauges.
  - `cpu.pressure` `some avg10 > 25%` pinpoints CPU runqueue starvation or `cpu.max` quota throttling.
