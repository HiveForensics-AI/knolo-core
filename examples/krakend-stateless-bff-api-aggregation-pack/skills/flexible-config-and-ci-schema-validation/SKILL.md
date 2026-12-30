---
name: flexible-config-and-ci-schema-validation
description: Compile modular KrakenD flexible-configuration templates and validate with krakend check --lint in CI.
---
# Modular Flexible Configuration & CI Lint Validation

## Operational Guidance
- Split large krakend.json files into modular Flexible Configuration templates (endpoints, backends, settings per environment) compiled at build time into one immutable artifact baked into the container image.
- Run krakend check -c krakend.json --lint --ddd in CI on every PR to catch duplicate routes, missing timeouts, overly permissive CORS, or broken JSON syntax before deployment.
