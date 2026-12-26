# Introspection, Field Suggestions, and Error Masking

## Hazard

Leaving `__schema` and `__type` introspection enabled on public production endpoints hands attackers a complete map of internal mutations, deprecated admin fields, and argument types. Even when introspection is disabled, default GraphQL engines return `Did you mean "adminResetToken"?` field suggestions that allow automated schema reconstruction, and unhandled resolver errors can leak SQL statements, file paths, or stack traces.

## Checklist

1. **Disable introspection in production**: Reject `__schema` and `__type` queries in production environments unless the caller is an authenticated internal developer on a private network. Distribute schemas out of band via CI artifacts or a private schema registry.
2. **Disable field suggestions**: Turn off `Did you mean ...` validation hints in production (for example via `NoSchemaIntrospectionCustomRule` plus disabling suggestion formatting) so invalid field probes return a generic error.
3. **Mask unexpected resolver errors**: Catch unhandled exceptions in `formatError` / error-masking plugins. Strip `extensions.exception.stacktrace`, raw database errors, and upstream URLs; log the full error server-side with a correlation ID and return a generic `INTERNAL_SERVER_ERROR` to the client.
4. **Uniform auth errors**: Return identical error messages for unknown users and invalid passwords to prevent account enumeration through GraphQL mutation responses.

## Verification

- Send `{ __schema { types { name } } }` against the production configuration and confirm it is rejected.
- Query a misspelled field name (for example `{ usr { id } }`) and confirm the response contains no `Did you mean` suggestion and no stack trace.
