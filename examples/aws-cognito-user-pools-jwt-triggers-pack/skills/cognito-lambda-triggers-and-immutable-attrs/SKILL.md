---
name: cognito-lambda-triggers-and-immutable-attrs
description: Avoid Cognito sign-in timeouts and schema lock-in by keeping Lambda triggers under 5s, using Pre-Token Generation v2, and never relying on custom mutable attributes for auth.
---
# Lambda Triggers & Schema Pitfalls

## Lifecycle Discipline
- Keep all Cognito synchronous Lambda triggers (`PreSignUp`, `PreTokenGeneration`, `PostConfirmation`) fast (`< 1–2s`; Cognito hard-times out at **5 seconds** and retries up to 3 times!) and strictly idempotent.
- Use **Pre-Token Generation V2_0** when injecting tenant IDs (`tenant_id`) or fine-grained scopes into `access_token` claims (remember V1 only customized `id_token`).
- Remember standard required/mutable attribute settings in a Cognito User Pool **cannot be changed after creation**—keep Cognito attributes minimal (`sub`, `email`) and store rich mutable user profiles in your own database keyed by immutable `sub`.
