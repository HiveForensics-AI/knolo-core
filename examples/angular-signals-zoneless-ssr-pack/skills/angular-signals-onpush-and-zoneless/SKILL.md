---
name: angular-signals-onpush-and-zoneless
description: Maximize Angular runtime performance and prepare for zoneless apps using signal(), computed(), ChangeDetectionStrategy.OnPush, and explicit input() signals.
---
# Angular Signals & Zoneless Readiness

## Reactivity Standards
- Adopt `ChangeDetectionStrategy.OnPush` across all `angular` components and derive template state with `signal()` and `computed()` instead of calling unmemoized methods in templates.
- Keep `effect()` strictly for genuine side effects (DOM canvas sync, logging, localStorage)—never use `effect()` to propagate state into another signal when `computed()` or `linkedSignal()` expresses the dependency declaratively.
- Avoid mutating signal arrays/objects in place; pass fresh immutable copies via `sig.update(items => [...items, next])` so equality checks fire predictably in zoneless mode.
