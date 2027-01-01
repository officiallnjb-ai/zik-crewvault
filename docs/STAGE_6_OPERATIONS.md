# Stage 6 — Operations and evidence

Stage 6 introduced task execution, employee evidence submission and manager review. Evidence uploads use server-generated object keys, a 10 MB size limit, MIME/signature checks, SHA-256 digests, authenticated downloads and audit events. Employees can read only evidence they uploaded for tasks currently assigned to them. Owner and manager roles can review evidence; finance can read evidence but cannot review it.

## Current storage configuration

The earlier VPS implementation used a private local directory. That storage mode is superseded for the Render deployment by the private Neon Object Storage adapter described in `RENDER_NEON_MIGRATION.md`. Render's local filesystem must not be treated as durable evidence storage. The Neon Object Storage bucket must remain private, and downloads must continue through authenticated application routes.

The source patch does not provide antivirus scanning, a retention policy or an automated backup job. Do not represent those controls as implemented unless separately configured and verified.
