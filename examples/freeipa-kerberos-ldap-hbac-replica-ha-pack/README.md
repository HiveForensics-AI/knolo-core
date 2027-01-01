# FreeIPA Identity Management, Kerberos/LDAP Multi-Master Replicas, HBAC/Sudo & Backup Pack

Original Apache-2.0 engineering runbook covering FreeIPA multi-master topology, HBAC/sudo policies, Dogtag CA renewal, SSSD client hardening, and ipa-backup DR.

## Included Skills
- `multi-master-topology-and-ca-renewal` - Multi-Master Replica Topology & CA Renewal Server
- `hbac-sudo-rules-and-sssd-caching` - HBAC Access Policies, Sudo Rules & SSSD Offline Cache
- `ipa-backup-and-disaster-recovery` - ipa-backup Full/Data Snapshots & Clean Replica Recovery

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 17834c95d77792fea11c3b65af08a953c7019892dff131b59b0b66a99d119906`)
- Verified `stateRoot`: `sha256-aea979d7271fd9b5a0fa99b671fc89e8d690ce241af7fa270ccacc36044d35b7`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/freeipa-kerberos-ldap-hbac-replica-ha-pack/build.mjs
node examples/freeipa-kerberos-ldap-hbac-replica-ha-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
