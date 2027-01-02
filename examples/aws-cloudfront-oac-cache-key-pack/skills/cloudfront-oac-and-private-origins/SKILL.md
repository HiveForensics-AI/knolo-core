---
name: cloudfront-oac-and-private-origins
description: Lock down S3 and ALB origins behind AWS CloudFront using SigV4 Origin Access Control (OAC), KMS key policies, and rotated custom origin headers.
---
# CloudFront Origin Access Control & Origin Isolation

## Origin Security
- Replace legacy OAI with **Origin Access Control (OAC)** (`SigV4` signing) in `cloudfront` for private S3 origins, keeping S3 Block Public Access enabled and adding explicit `aws:SourceArn` conditions on both the S3 bucket policy and KMS key policy.
- Protect ALB/API Gateway origins from direct bypass by injecting a rotated custom header (`X-Origin-Verify`) from CloudFront and enforcing an AWS WAF rule on the ALB that rejects requests without the matching secret.
- Always set `ViewerProtocolPolicy: redirect-to-https` and enforce TLS 1.2+ (`TLSv1.2_2021`).
