# Distro Backports, Reachability, and False-Positive Checks

## Rule

Linux distributions (Debian, Ubuntu, RHEL, AlmaLinux, Alpine) routinely backport security patches while keeping the upstream major.minor software version unchanged. Agents must inspect vendor security advisories and package revision strings before declaring a system vulnerable or dismissing a scanner alert as a false positive.

## Validation Checklist

1. **Package Revision Over Upstream Banner**: Never judge vulnerability status solely from `nginx -v`, `sshd -V`, or HTTP `Server` headers on distro-managed packages. Query the package database (`dpkg-query -W`, `rpm -q --changelog`, `apk info -v`) and compare the full epoch-version-release string against the distro security tracker (USN, DSA, RHSA, ALSA).
2. **Reachability Evidence Standard**: Marking a KEV dependency as "not reachable" requires proving that the vulnerable function or module is never imported, loaded, or invoked under any production configuration or attacker-controlled input. A static grep for one symbol name is insufficient when frameworks use dynamic dispatch or reflection.
3. **Configuration Dependency Proof**: If a CVE only triggers under a specific configuration flag (for example, `mod_proxy` enabled or HTTP/2 push active), capture the live effective configuration dump (`nginx -T`, `apachectl -M`, rendered Helm manifest) rather than checking only the default template in Git.
4. **Fail-Closed Default**: When package lineage, container base layer provenance, or active runtime configuration cannot be verified cleanly, treat the asset as vulnerable until direct host inspection proves otherwise.
