# Egress Policies: CoreDNS, Cloud Metadata Blocking, and `ipBlock`

The instant you add a default-deny `Egress` policy to a namespace, EVERY outbound DNS lookup fails unless you explicitly allow traffic to `kube-dns` / CoreDNS!

## Safe egress patterns

- Add a dedicated namespace-wide DNS allow policy permitting egress on BOTH `UDP/53` and `TCP/53` (TCP 53 is needed for large DNSSEC/SRV responses!) targeted strictly to `namespaceSelector: { matchLabels: { kubernetes.io/metadata.name: kube-system } }` + `podSelector: { matchLabels: { k8s-app: kube-dns } }` (verify your cluster's exact CoreDNS pod label!).
- When allowing general internet egress via `ipBlock`, explicitly carve out RFC1918 private networks and cloud instance metadata (`169.254.169.254/32`) inside `except:` (`cidr: 0.0.0.0/0`, `except: [10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 169.254.0.0/16]`) to block SSRF against IMDS and internal VPC services!
- Remember `NetworkPolicy` evaluates on **post-DNAT pod IPs and target container ports** (NOT ClusterIP Service IPs or Service `port` numbers!): if a Service maps port `80` -> container `targetPort: 8080`, the `NetworkPolicy` MUST allow port `8080`!
