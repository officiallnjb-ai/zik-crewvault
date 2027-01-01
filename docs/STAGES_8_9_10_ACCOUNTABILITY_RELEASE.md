# Stages 8–10 — Accountability intelligence, reporting, audit and release checks

## Stage 8: Accountability intelligence

`GET /api/intelligence?organizationId=...` returns deterministic, explainable indicators for overdue tasks, evidence awaiting review, rejected evidence, expenses without receipts, pending expense decisions and open assignments. Each indicator includes its rule, count and recommended operational follow-up. These are workflow signals, not fraud determinations, risk scores, or proof of misconduct. Access requires `reports:read`.

## Stage 9: Reports and audit trail

`GET /api/reports?organizationId=...` returns organization-level aggregate counts and totals for projects, tasks, budgets, allocations, expenses, evidence and transactions. `GET /api/audit?organizationId=...` returns the latest 100 organization audit events. Audit access requires `audit:read`; report access requires `reports:read`. Employee permissions do not include either permission.

The Intelligence, Reports and Audit workspaces now load their corresponding live API data instead of displaying static placeholder cards.

## Stage 10A: Pre-migration checks

Run `scripts/pre-migration-check.sh` from the repository root in Termux or another Node environment. It installs the lockfile dependencies, generates Prisma Client, runs automated tests, lint and the production build. A passing local run does not prove live Neon PostgreSQL, Neon Object Storage or Render connectivity.

## Stage 10B: Post-migration checks

After configuring the deployed service, set `CREWVAULT_BASE_URL`, `CREWVAULT_TEST_EMAIL` and `CREWVAULT_TEST_PASSWORD`, then run `scripts/post-migration-check.sh`. The script checks the Render health endpoint (including the Neon database query), logs in with the dedicated test account, confirms its active organization membership, exercises the read APIs, and verifies the expected role-based HTTP permission boundaries for finance, reconciliation, reports, intelligence and audit. Separately perform authenticated write-flow checks: project/task lifecycle, evidence upload/review/download, expense submission/review/approval/rejection/history, and allocation approval. Verify the private Neon Object Storage upload/download round trip using configured credentials. Do not use real payment funds for acceptance tests.

The post-migration checks are included in this same source package so the deployed application can be verified without maintaining a separate competing project archive.
