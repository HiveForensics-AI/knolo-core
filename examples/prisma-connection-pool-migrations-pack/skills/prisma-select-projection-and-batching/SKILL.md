---
name: prisma-select-projection-and-batching
description: Keep Prisma queries fast and lean using explicit select/include projections, relationLoadStrategy joins, and cursor pagination.
---
# Query Efficiency & Payload Hygiene

## Performance Patterns
- Use explicit `select` on high-traffic queries so sensitive columns (`passwordHash`, large JSON blobs) are never fetched over the wire or leaked to serializers.
- Avoid `for (const item of items) { await prisma.child.findMany(...) }` N+1 loops—use `include`, `where: { parentId: { in: ids } }`, or `relationLoadStrategy: 'join'`.
- Replace deep `skip: 50000` offset pagination with cursor pagination (`cursor: { id: lastId }, skip: 1, take: 50`) backed by an indexed unique column.
