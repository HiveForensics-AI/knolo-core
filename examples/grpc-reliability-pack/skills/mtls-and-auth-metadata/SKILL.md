# gRPC mTLS Verification and Auth Metadata Boundaries

## Hazard

Disabling TLS certificate verification (`InsecureSkipVerify`, insecure credentials in production) or trusting unauthenticated caller-supplied metadata headers such as `x-user-id` lets any network peer impersonate arbitrary principals. Attaching bearer tokens to an insecure channel also transmits credentials in cleartext.

## Checklist

1. Use TLS or mutual TLS (mTLS) on all non-loopback channels; verify the peer certificate chain and expected SAN/SPIFFE identity on both client and server.
2. Bind per-RPC credentials (`PerRPCCredentials` / call credentials) only to TLS-authenticated channels so gRPC refuses to send bearer tokens over plaintext transports.
3. Authenticate every RPC in a server interceptor before handler execution, deriving caller identity strictly from verified mTLS peer certificates or signed tokens—never from unverified request metadata fields like `x-user-id` or `x-tenant-id`.
4. Strip or overwrite untrusted internal routing headers at the ingress gateway before forwarding metadata downstream.
5. Keep stack traces, SQL errors, private keys, and internal hostnames out of `grpc-message` and rich `Status` error details returned to external callers.
