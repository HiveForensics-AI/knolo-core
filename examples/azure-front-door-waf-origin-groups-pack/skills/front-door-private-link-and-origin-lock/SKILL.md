---
name: front-door-private-link-and-origin-lock
description: Eliminate direct-to-origin bypasses on Azure by pairing Azure Front Door Premium with Private Link origins or strict X-Azure-FDID validation.
---
# Azure Front Door Origin Isolation

## Origin Security
- Prefer **Azure Front Door Premium** with **Private Link** enabled directly to internal App Service, AKS Internal Load Balancer, or Azure Storage origins so origins have **zero public internet exposure** in `front-door`.
- When using Standard tier with public origins, enforce both the `AzureFrontDoor.Backend` NSG service tag **and** strict verification of your exact `X-Azure-FDID` header UUID on the origin so another Azure tenant's Front Door cannot proxy to your backend.
- Enable HTTPS-only forwarding (`ForwardingProtocol: HttpsOnly`) and enforce TLS 1.2+ with managed certificates.
