# Stage 7.5 — Expense approval history

This stage adds an immutable, append-only event record for each expense lifecycle transition: submission, review, approval and rejection. Each event records the organization, expense, actor membership, actor role, action, previous and resulting status, optional note, and timestamp.

The event is written in the same database transaction as the expense state change and the existing audit event. The history endpoint requires organization expense-read permission and restricts employees to expenses they submitted.

The migration is additive and does not rewrite existing expense records. Existing expenses will have no historical event rows until a new transition is recorded. No historical events are fabricated.
