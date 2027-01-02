---
name: hibernate-osiv-ban-and-fetch-plans
description: Eliminate silent N+1 queries and DB connection starvation in Hibernate/JPA by disabling OSIV, forcing FetchType.LAZY on @ManyToOne, and using JOIN FETCH/EntityGraph.
---
# Hibernate Fetch Plans & Disabling Open-Session-in-View

## Persistence Invariants
- Always set `spring.jpa.open-in-view=false` in production so HTTP JSON serialization never holds a HikariCP database connection open or triggers accidental lazy queries outside `@Transactional` boundaries in `hibernate`.
- Explicitly set `fetch = FetchType.LAZY` on every `@ManyToOne` and `@OneToOne` association (JPA defaults them to `EAGER`!) and load needed graphs per use case via `@EntityGraph` or JPQL `JOIN FETCH`.
- Never combine `JOIN FETCH` on a `@OneToMany` collection with `Pageable` pagination (`HHH90003004` fetches all rows into JVM RAM); paginate entity IDs first, then fetch associations for those IDs.
