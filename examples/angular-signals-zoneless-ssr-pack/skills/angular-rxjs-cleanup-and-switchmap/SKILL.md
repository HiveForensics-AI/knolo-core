---
name: angular-rxjs-cleanup-and-switchmap
description: Prevent memory leaks and out-of-order HTTP responses in Angular using takeUntilDestroyed(), async pipe/toSignal, and switchMap/exhaustMap.
---
# RxJS Subscription Hygiene & Concurrency Operators

## Stream Safety
- Terminate every manual `.subscribe()` with `takeUntilDestroyed(this.destroyRef)` (or eliminate manual subscriptions entirely via `toSignal()` / `async` pipe).
- Choose flattening operators deliberately: `switchMap` for cancellable search/typeahead reads, `exhaustMap` for login/payment form submits (ignoring double clicks), and `concatMap` for ordered writes.
- Use `track item.id` (never `$index` for mutable lists) in `@for` control flow blocks to avoid unnecessary DOM teardown.
