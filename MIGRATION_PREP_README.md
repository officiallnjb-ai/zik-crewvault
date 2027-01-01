# ZIK CREWVAULT — merged development and migration package

This is one continuation of the existing `officiallnjb-ai/zik-crewvault` application. It merges the original source snapshot with the earlier Render/Neon Object Storage preparation work and the remaining Stage 7.5–10 implementation. It is not a second application or a separate migration-only project.

## Included development work

- Existing organization, team, project, task, VIBED, budget, allocation, ledger, evidence and expense functionality.
- Stage 7.5 expense lifecycle history, written transactionally with submission/review/approval/rejection and exposed through a permission-checked history endpoint.
- Stage 7.6 ledger reconciliation by journal and currency using integer minor-unit arithmetic.
- Stage 7.7 finance dashboard expense totals alongside budgets, allocations and ledger activity.
- Stage 8 deterministic, explainable accountability indicators.
- Stage 9 live organization reports and a role-gated audit trail.
- Stage 10 pre-migration validation and authenticated post-migration smoke-check scripts.

## Included migration preparation

- Prisma CLI uses `DIRECT_URL` for migrations and runtime Prisma uses pooled `DATABASE_URL`.
- Evidence and receipt objects use private Neon Object Storage S3-compatible storage; downloads remain behind authenticated application routes.
- Render environment template and Neon/Render deployment guide.
- Existing GitHub application is preserved. `scripts/apply-and-push-to-existing-github.sh` checks the known base commit before overlaying, validating, committing and pushing; it stops rather than overwriting a changed remote branch.

## Validation status

See `VALIDATION_STATUS.md`. The Node automated test suite currently reports 61 passed, 0 failed and 1 skipped (live Neon Object Storage integration). npm dependency installation could not complete in the preparation environment because npm registry DNS failed, so Prisma validation, ESLint and Next.js production build remain to be run with registry access using `scripts/pre-migration-check.sh`.

No production secrets are included. No Neon migration, Neon Object Storage upload or Render deployment has been performed by this package preparation.
