---
name: adyen-braintree-settlement-reconciliation
description: Catch silent ledger drift and stay PCI SAQ-A compliant by reconciling daily Adyen/Braintree settlement reports and tokenizing cards strictly in Drop-in/Hosted Fields.
---
# Reconciliation & PCI Scope Hygiene

## Financial Controls
- Never let raw PAN/CVV touch your backend servers—use Adyen Drop-in/Web Components or Braintree Hosted Fields so your systems stay inside minimal **PCI DSS SAQ-A** scope.
- Automate daily reconciliation jobs comparing your internal double-entry ledger against Adyen Settlement Detail / Balance Platform reports (matching `pspReference`, `merchantReference`, fees, FX, refunds, and chargebacks) and alert on any variance > $0.01.
- Track `CHARGEBACK` / `NOTIFICATION_OF_CHARGEBACK` webhooks automatically with response deadlines so dispute evidence is submitted before expiration.
