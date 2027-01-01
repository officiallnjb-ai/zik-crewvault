# Stages 7.6–7.7 — Ledger reconciliation and finance dashboard

## Stage 7.6: Ledger reconciliation

The reconciliation endpoint checks posted ledger entries grouped by journal and currency. It uses integer minor-unit arithmetic, reports balanced and unbalanced journal/currency groups, and separately identifies empty journals. It is read-only and requires `finance:read` permission. An empty journal is reported as an exception; it is not silently treated as balanced.

## Stage 7.7: Finance dashboard

The finance summary now includes expense totals grouped by status and currency alongside budgets, allocations and ledger activity. The dashboard exposes this expense oversight summary without giving roles additional write permissions. The existing role checks remain authoritative for allocation requests and decisions.

The reconciliation result is available at `GET /api/finance/reconciliation?organizationId=...` and requires an authenticated organization membership with finance-read permission.
