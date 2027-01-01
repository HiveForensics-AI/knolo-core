---
name: olc-mdb-sizing-and-index-hygiene
description: Manage OpenLDAP dynamically with ldapmodify and size LMDB map space and indexes cleanly.
---
# cn=config (OLC), LMDB maxsize & Attribute Indexing

## Operational Guidance
- Set olcDbMaxSize generously above projected directory size because LMDB allocates sparse virtual memory and fails writes immediately if maxsize is exhausted.
- Maintain eq,pres,sub indexes on uid, cn, mail, member, and memberOf, and run slapindex offline under the ldap user whenever adding new index definitions.
