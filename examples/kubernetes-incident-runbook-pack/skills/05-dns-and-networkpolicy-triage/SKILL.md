---
name: dns-and-networkpolicy-triage
description: Troubleshoot Kubernetes CoreDNS ndots:5 latency amplification, egress NetworkPolicy blocking UDP and TCP port 53, Service selector and targetPort mismatches, and conntrack drops.
---

# DNS, CoreDNS, and NetworkPolicy Triage

## Symptoms

- External HTTPS or API calls experience intermittent 5-second timeouts or elevated tail latency (`EAI_AGAIN`, `i/o timeout`, `Temporary failure in name resolution`).
- All outbound traffic fails right after applying a default-deny egress `NetworkPolicy`, including in-cluster `Service` lookups.
- Connections to a `ClusterIP` `Service` return `Connection refused` or hang with zero backends even though target pods are `Ready`.

## CoreDNS and `ndots:5` Amplification

By default, kubelet injects `/etc/resolv.conf` with `options ndots:5` and three search domains (`<ns>.svc.cluster.local`, `svc.cluster.local`, `cluster.local`):

- **Search-path amplification**: Any hostname containing fewer than 5 dots (such as `api.payments.example`) is treated as relative first. The stub resolver issues up to 4 search-domain queries (both `A` and `AAAA`, up to 8 UDP packets) before finally querying the absolute name. Under heavy QPS this saturates CoreDNS replicas and Linux `nf_conntrack` tables.
- **Mitigations**:
  - Append a trailing dot to external FQDNs where clients permit it (`api.payments.example.`), or lower `ndots` per pod via `spec.dnsConfig.options: [{ name: ndots, value: "2" }]` (short names like `redis` or `redis.cache` still resolve via search domains, while 3-label external hosts skip search expansion).
  - Add `{ name: single-request-reopen }` when parallel `A`/`AAAA` lookups over the same UDP source port race in `conntrack` and trigger 5-second retry stalls.
  - Deploy `NodeLocal DNSCache` (`169.254.20.10`) on high-QPS nodes to eliminate UDP `conntrack` entries for cluster DNS.

## Egress NetworkPolicy Blocking DNS

Applying an egress default-deny `NetworkPolicy` (`policyTypes: [Egress]` with empty `egress: []`) blocks DNS resolution unless DNS traffic is explicitly permitted:

- **Allow both UDP and TCP port `53`**: Standard lookups use UDP `53`, while large responses (EDNS truncation, headless services with many endpoints, DNSSEC) fall back to TCP `53`.
- **Match CoreDNS pods and namespace**: Permit egress to `namespaceSelector: { matchLabels: { kubernetes.io/metadata.name: kube-system } }` and `podSelector: { matchLabels: { k8s-app: kube-dns } }` on ports `53/UDP` and `53/TCP`.
- **CNI prerequisite**: Confirm the cluster CNI enforces `NetworkPolicy` objects; clusters running basic flannel without a policy controller silently ignore policies.

## Service Selector and `targetPort` Mismatches

- **Empty `EndpointSlice`**: If `kubectl get endpointslices -l kubernetes.io/service-name=<svc>` lists no ready addresses, compare `Service.spec.selector` against pod labels (`kubectl get pods --show-labels`) and verify pods pass `readinessProbe`.
- **Wrong `targetPort`**: `Service.spec.ports[].port` is the cluster-facing port, while `targetPort` must match either the container's listening numeric port or the exact `ports[].name` declared on the pod container spec. If `targetPort` is omitted, Kubernetes defaults it to `port`.

## Triage Commands

Verify ready `EndpointSlice` backends, inspect namespace `NetworkPolicy` rules, check CoreDNS pods and logs, and test `/etc/resolv.conf` directly from an ephemeral debug container:

```bash
kubectl get endpointslices -n <ns> -l kubernetes.io/service-name=<svc> -o wide
kubectl get networkpolicy -n <ns> -o yaml
kubectl get pods -n kube-system -l k8s-app=kube-dns -o wide
kubectl logs -n kube-system -l k8s-app=kube-dns --tail=100
kubectl debug -it <pod> -n <ns> --image=busybox:1.36 -- sh -c 'cat /etc/resolv.conf && nslookup kubernetes.default.svc.cluster.local'
```

## Remediation and Guardrails

1. Pair every namespace egress default-deny `NetworkPolicy` with a reusable allow-CoreDNS policy covering both `UDP/53` and `TCP/53`.
2. Tune `dnsConfig.options` (`ndots: "2"`, `single-request-reopen`) on outbound-heavy microservices and monitor `coredns_dns_responses_total{rcode="NXDOMAIN"}` alongside node `nf_conntrack_count / nf_conntrack_max`.
3. Use named `containerPort` / `targetPort` values consistently across `Deployment` and `Service` manifests so port refactors cannot silently blackhole traffic.
