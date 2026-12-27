---
name: r2-presigned-uploads-and-size-bounds
description: Offload large user uploads cleanly onto Cloudflare R2 using short-lived S3-compatible presigned PUT URLs with signed ContentLength and strict CORS.
---
# Cloudflare R2 Presigned Uploads & CORS

## Upload Security
- Keep heavy binary uploads off application servers by minting short-lived (`60–300s`) S3-compatible presigned `PUT` URLs targeting `cloudflare-r2` (`https://<account_id>.r2.cloudflarestorage.com`) with `region: 'auto'` and explicit `ContentType` + `ContentLength` constraints signed into the URL.
- Generate opaque server-controlled object keys (`uploads/${tenantId}/${uuid}`) rather than trusting raw user filenames, and verify uploaded magic bytes / malware scans asynchronously before marking assets public.
- Configure narrow bucket CORS rules allowing only your exact frontend origin(s), `PUT`/`GET`, and minimal headers (never `*` on writable private buckets).
