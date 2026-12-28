---
name: eks-vpc-cni-prefix-delegation-and-ips
description: Prevent Pending pods from VPC IP exhaustion on Amazon EKS by enabling VPC CNI ENABLE_PREFIX_DELEGATION, tuning WARM_PREFIX_TARGET, and sizing subnets.
---
# VPC CNI IP Scaling & Prefix Delegation

## Networking Hygiene
- Enable `ENABLE_PREFIX_DELEGATION=true` with `WARM_PREFIX_TARGET=1` on the `aws-node` VPC CNI add-on for Nitro instances so each ENI allocates `/28` prefixes (16 IPs per slot), raising pod density per node 3x–4x while cutting EC2 `AssignPrivateIpAddresses` API throttling.
- Monitor available IPs per EKS subnet (`aws_vpc_cni_ip_available`)—exhausting private `/24` subnets halts pod scheduling and ALB target registration simultaneously; attach a secondary `100.64.0.0/16` CIDR via CNI Custom Networking if RFC1918 space is tight.
- Pin EKS Managed Add-ons (`vpc-cni`, `coredns`, `kube-proxy`, `aws-ebs-csi-driver`, `eks-pod-identity-agent`) declaratively in Terraform and upgrade them in lockstep with Kubernetes minor versions.
