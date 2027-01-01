# ZIK CREWVAULT

**Financial accountability beyond the transaction.**

ZIK CREWVAULT is a project-based financial operations and execution accountability platform.

It connects business expenditure to assigned responsibilities, approved budgets, supporting evidence and manager-approved deliverables.

## Core capabilities

- Organisation and team management
- Client projects and budget allocation
- Task assignment and approval workflows
- VIBED virtual card integration
- Transaction monitoring and reconciliation
- Receipt and deliverable evidence management
- Explainable accountability intelligence
- Audit history and project reporting

## Technology

- Next.js and TypeScript
- PostgreSQL
- Prisma
- Tailwind CSS
- Docker
- GitHub Actions

## Development and deployment

The repository is the application source. Local validation is run from `apps/web`; deployment uses Neon PostgreSQL for data and private Neon Object Storage (S3-compatible) storage for receipts and evidence, with Render hosting the Next.js application. See `docs/RENDER_NEON_MIGRATION.md` for the deployment configuration.

Run `scripts/pre-migration-check.sh` before deployment. After deployment, configure a dedicated test account and run `scripts/post-migration-check.sh` as documented in `docs/STAGES_8_9_10_ACCOUNTABILITY_RELEASE.md`.

Never commit API keys, passwords, tokens, private customer information or production secrets.

## Project status

The source includes organization operations, VIBED integration, budgets and allocations, financial ledger journals, evidence and expense workflows, expense approval history, reconciliation, accountability indicators, reporting and audit APIs. Production service connectivity and authenticated end-to-end acceptance must still be verified against the configured Neon PostgreSQL, Neon Object Storage and Render services.
