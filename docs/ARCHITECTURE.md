# ZIK CREWVAULT — Architecture

## 1. Application structure

CREWVAULT begins as a modular monolith.

- apps/web: Next.js application, interface and server-side APIs.
- PostgreSQL: persistent application data.
- Prisma: database schema, migrations and data access.
- Docker: reproducible infrastructure.
- GitHub Actions: automated checks and CI.

## 2. Business modules

1. Identity and organisation management
2. Projects and client budgets
3. Tasks, assignments and approvals
4. Cards and financial operations
5. Transactions and reconciliation
6. Receipts and deliverable evidence
7. Accountability intelligence
8. Audit history and reporting

## 3. Financial integration

VIBED is the external card infrastructure provider.

All API credentials remain server-side. Webhooks must be validated against the raw request body using the documented signature algorithm.

Webhook processing must be idempotent. Duplicate events must not create duplicate financial records.

## 4. Evidence integrity

A receipt documents a claimed expense; it does not prove successful task completion.

Evidence assessment must communicate uncertainty. Manager approval remains an explicit decision.

Evidence records should preserve timestamps, submitter identity, file hashes and review history.

## 5. Security principles

- Least-privilege access
- Server-side secrets
- Input validation
- Organisation-level data isolation
- Signed webhook validation
- Idempotent financial event handling
- Auditable approval decisions
- No unsupported claims of immutable audit storage

## 6. Development sequence

Foundation -> Identity -> Projects and budgets -> Tasks and approvals -> VIBED integration -> Evidence -> Intelligence -> Audit and reporting -> End-to-end testing.
