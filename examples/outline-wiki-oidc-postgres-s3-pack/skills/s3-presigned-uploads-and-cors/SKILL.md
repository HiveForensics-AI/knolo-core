---
name: s3-presigned-uploads-and-cors
description: Configure Outline S3/MinIO attachment storage with strict bucket CORS and private ACL policies.
---
# Private S3 Attachment Buckets & Exact CORS Policies

## Operational Guidance
- Use FILE_STORAGE=s3 with AWS_S3_ACL=private so Outline serves images and PDFs via short-lived presigned URLs rather than making internal architecture diagrams world-public on S3.
- Configure narrow S3 bucket CORS AllowedOrigins matching your exact Outline HTTPS URL and keep FILE_STORAGE_UPLOAD_MAX_SIZE bounded to prevent storage abuse.
