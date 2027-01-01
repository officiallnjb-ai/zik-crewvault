# Render + Neon deployment configuration

## Required Render environment variables

- `DATABASE_URL`: Neon pooled connection string for application runtime.
- `DIRECT_URL`: Neon direct (non-pooled) connection string for Prisma CLI migrations.
- `AUTH_SECRET`: unique random secret of at least 32 bytes; generate locally with `openssl rand -hex 32`.
- `AWS_ENDPOINT_URL_S3`: S3-compatible endpoint shown in the Neon project's Storage connection details.
- `AWS_REGION`: region shown by Neon Storage (for this Frankfurt project, `eu-central-1`).
- `AWS_ACCESS_KEY_ID`: Neon Storage credential token ID.
- `AWS_SECRET_ACCESS_KEY`: Neon Storage credential secret.
- `AWS_BUCKET_NAME`: name of the private Neon Object Storage bucket, e.g. `zik-crewvault-private`.
- `APP_ORIGIN`: the exact public Render service origin, used to construct invitation links.

Do not commit real values or paste secrets into issue trackers or chat. Create a Neon Storage credential with both `storage:read` and `storage:write` scopes. Create the bucket in the same Neon project/branch used by the application and keep it private. Neon displays the generated secret only once; store it securely.

## Render Free build and start

Set Render's Root Directory to `apps/web`. Because Render's pre-deploy command is only available on paid web services, run the initial schema migration at the end of the successful build command on the Free plan:

```sh
npm ci && npx prisma generate --config prisma7.config.ts && npm run build && npx prisma migrate deploy --config prisma7.config.ts
```

This ensures install, client generation, and production build succeed before the migration command runs. `migrate deploy` is repeatable and applies only migrations not already recorded. For future schema changes, use backward-compatible migrations so an already-running version remains compatible if a later deployment fails.

Start command:

```sh
npm run start -- --hostname 0.0.0.0 --port $PORT
```

`prisma7.config.ts` selects `DIRECT_URL` for migration commands and falls back to `DATABASE_URL` for local development. The app's Prisma adapter continues to use `DATABASE_URL`.

## Private file storage

Evidence and receipt objects are stored in a private Neon Object Storage bucket using its S3-compatible endpoint and AWS Signature Version 4. Requests use path-style addressing (`/<bucket>/<area>/<key>`) and sign with the configured `AWS_REGION`. Object keys are random 64-character lowercase hexadecimal identifiers, namespaced under `evidence/` or `expenses/`. Downloads continue to pass through the authenticated application routes; no public bucket or public object URL is used.

The application requires `storage:read` and `storage:write` on its Neon Storage credential. Do not configure public access. The application validates object keys before network access and fails closed if any required storage setting is missing.

## Invitations

Invitation delivery by email is intentionally disabled. The application retains copyable invitation links; do not configure email-provider credentials for this deployment.

## Health check

Configure Render's health check path as `/api/health`. A healthy response requires the app to reach Neon.

## Existing source and deployment workflow

This package is designed to continue the existing GitHub repository, not create a duplicate. Before pushing, verify that GitHub `main` still matches the audited base commit expected by `scripts/apply-and-push-to-existing-github.sh`. Never force-push or overwrite newer remote work. Run the full pre-migration validation, commit and push only after validation passes, then verify the remote commit.
