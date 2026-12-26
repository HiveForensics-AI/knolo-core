# Hibernate / JPA EntityGraph Fetch Plans, Optimistic Locking & Open-Session-in-View Bans Knowledge Pack

JVM persistence engineering for Hibernate/JPA lazy loading safety, DTO projections, @Version optimistic locking, and batch insert/update tuning.

## Included Skills
- `hibernate-osiv-ban-and-fetch-plans` - Disabling spring.jpa.open-in-view, Default LAZY ToOne & EntityGraph/JOIN FETCH
- `hibernate-dto-projections-and-batching` - Read-Only DTO Projections, @Transactional(readOnly=true) & JDBC Batching
- `hibernate-optimistic-locking-and-equals` - @Version Optimistic Locking, Safe equals/hashCode & Avoiding CascadeType.ALL

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: f07b3b2e779cc24c67d4f6bd9430f5bdd3e68e73da2f1f5ebbfdfd017ec7e571`)
- Verified `stateRoot`: `sha256-93ba37b95b1f32f7dd7e6a7f128b0e6a355e0ea93a0f5ce35645bbb8f49acd28`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/hibernate-jpa-n-plus-one-locks-pack/build.mjs
node examples/hibernate-jpa-n-plus-one-locks-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
