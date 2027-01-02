---
name: hibernate-optimistic-locking-and-equals
description: Prevent lost updates and broken Hibernate Set collections using @Version locking, stable entity hashCode, and explicit cascade rules.
---
# Concurrency & Entity Equality Contracts

## Correctness Rules
- Annotate mutable aggregate roots with `@Version` for optimistic locking (or `@Lock(LockModeType.PESSIMISTIC_WRITE)` with lock timeout for contended rows) so concurrent edits never silently overwrite each other.
- Never include mutable fields or `@GeneratedValue` IDs directly in `hashCode()` if entities enter a `Set` before persist; use a constant class `hashCode()` (or immutable natural business key) paired with `HibernateProxy`-aware `equals()`.
- Avoid blind `CascadeType.ALL` / `REMOVE` on `@ManyToMany` or parent references, which can unexpectedly delete shared rows.
