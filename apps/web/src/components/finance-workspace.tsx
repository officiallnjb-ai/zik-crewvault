"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

type Budget = {
  id: string;
  name: string;
  amount: string;
  currency: string;
  status: string;
  approvedAllocations: string;
  availableAmount: string;
  project?: { id: string; name: string } | null;
};

type Allocation = {
  id: string;
  budgetId: string;
  amount: string;
  currency: string;
  purpose: string;
  status: string;
  decisionNote?: string | null;
  createdAt: string;
};

type LedgerEntry = {
  id: string;
  journalId: string;
  accountCode: string;
  entryType: string;
  direction: string;
  amount: string;
  currency: string;
  description: string;
  occurredAt: string;
};

type Summary = {
  budgets: Budget[];
  allocations: Allocation[];
  ledgerEntries: LedgerEntry[];
  totals: Array<{
    currency: string;
    budgeted: string;
    approved: string;
    pending: string;
  }>;
  expenses: Array<{ status: string; currency: string; count: number; total: string }>;
};

type Session = {
  user?: {
    memberships?: Array<{
      organizationId?: string;
      organization?: { id: string };
      role: string;
      status: string;
    }>;
  };
};

function money(value: string | number, currency: string) {
  return `${currency} ${Number(value).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function statusClass(status: string) {
  if (status === "APPROVED") return "status-approved";
  if (status === "PENDING") return "status-pending";
  if (["REJECTED", "CANCELLED"].includes(status)) return "status-danger";
  return "status-neutral";
}

export function FinanceWorkspace() {
  const [organizationId, setOrganizationId] = useState("");
  const [role, setRole] = useState("");
  const [summary, setSummary] = useState<Summary>({
    budgets: [], allocations: [], ledgerEntries: [], totals: [], expenses: [],
  });
  const [budgetId, setBudgetId] = useState("");
  const [amount, setAmount] = useState("");
  const [purpose, setPurpose] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const canRequest = ["OWNER", "ADMIN", "MANAGER", "FINANCE"].includes(role);
  const canDecide = ["OWNER", "FINANCE"].includes(role);
  const canViewLedger = ["OWNER", "ADMIN", "FINANCE", "VIEWER"].includes(role);

  const load = useCallback(async () => {
    try {
      const sessionResponse = await fetch("/api/auth/me", { cache: "no-store" });
      if (!sessionResponse.ok) throw new Error("Please sign in to access finance.");

      const session = await sessionResponse.json() as Session;
      const membership = session.user?.memberships?.find((item) => item.status === "ACTIVE");
      const orgId = membership?.organizationId ?? membership?.organization?.id ?? "";
      if (!orgId) throw new Error("No active organisation membership was found.");

      setOrganizationId(orgId);
      setRole(membership?.role ?? "");

      const response = await fetch(
        `/api/finance/summary?organizationId=${encodeURIComponent(orgId)}`,
        { cache: "no-store" },
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to load financial records.");

      setSummary(data as Summary);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load finance.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function requestAllocation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!organizationId || !budgetId || !amount || !purpose.trim()) return;

    setBusy(true);
    setError("");
    setNotice("");
    try {
      const budget = summary.budgets.find((item) => item.id === budgetId);
      if (!budget) throw new Error("Select a valid budget.");

      const response = await fetch("/api/allocations", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify({
          organizationId,
          budgetId,
          amount: Number(amount),
          currency: budget.currency,
          purpose: purpose.trim(),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Allocation request failed.");

      setNotice("Allocation request submitted for financial review.");
      setAmount("");
      setPurpose("");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Allocation request failed.");
    } finally {
      setBusy(false);
    }
  }

  async function decideAllocation(id: string, action: "approve" | "reject") {
    const note = action === "reject"
      ? window.prompt("Reason for rejecting this allocation:") ?? ""
      : "";
    if (action === "reject" && !note.trim()) return;

    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/allocations", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify({
          organizationId,
          allocationId: id,
          action,
          decisionNote: note.trim() || undefined,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to update allocation.");

      setNotice(action === "approve" ? "Allocation approved and ledger posted." : "Allocation rejected.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to update allocation.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <section className="workspace-panel"><p>Loading financial workspace…</p></section>;

  return (
    <div className="workspace-content">
      <header className="page-heading">
        <div>
          <p className="eyebrow">ZIK TECHNOLOGIES · CREWVAULT</p>
          <h1>Financial operations</h1>
          <p>Financial accountability beyond the transaction.</p>
        </div>
      </header>

      {error && <p className="form-error" role="alert">{error}</p>}
      {notice && <p className="form-success" role="status">{notice}</p>}

      <section className="workspace-panel">
        <h2>Financial overview</h2>
        {summary.totals.length === 0 ? (
          <p>No financial activity has been recorded yet.</p>
        ) : (
          <div className="stats-grid">
            {summary.totals.map((item) => (
              <div className="stat-card" key={item.currency}>
                <span>{item.currency} · Budgeted</span>
                <strong>{money(item.budgeted, item.currency)}</strong>
                <small>Approved: {money(item.approved, item.currency)}</small>
                <small>Awaiting decision: {money(item.pending, item.currency)}</small>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="workspace-panel">
        <h2>Expense oversight</h2>
        {summary.expenses.length === 0 ? <p>No expense submissions have been recorded.</p> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Status</th><th>Currency</th><th>Submissions</th><th>Total amount</th></tr></thead>
              <tbody>{summary.expenses.map((item) => (
                <tr key={`${item.status}-${item.currency}`}>
                  <td><span className={statusClass(item.status)}>{item.status}</span></td>
                  <td>{item.currency}</td><td>{item.count}</td><td>{money(item.total, item.currency)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>

      <section className="workspace-panel">
        <h2>Budgets and available funds</h2>
        {summary.budgets.length === 0 ? (
          <p>No budgets have been created for this organisation.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Budget</th><th>Project</th><th>Budgeted</th><th>Allocated</th><th>Available</th><th>Status</th></tr>
              </thead>
              <tbody>
                {summary.budgets.map((item) => (
                  <tr key={item.id}>
                    <td>{item.name}</td>
                    <td>{item.project?.name ?? "Organisation-wide"}</td>
                    <td>{money(item.amount, item.currency)}</td>
                    <td>{money(item.approvedAllocations, item.currency)}</td>
                    <td>{money(item.availableAmount, item.currency)}</td>
                    <td><span className={statusClass(item.status)}>{item.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {canRequest && (
        <section className="workspace-panel">
          <h2>Request a fund allocation</h2>
          <p>Requests remain pending until an authorised finance decision is made.</p>
          <form onSubmit={requestAllocation} className="workspace-form">
            <label>
              Budget
              <select
                value={budgetId}
                onChange={(event) => {
                  setBudgetId(event.target.value);
                }}
                required
              >
                <option value="">Select a budget</option>
                {summary.budgets.filter((item) => item.status === "ACTIVE").map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} · {item.currency} {item.availableAmount} available
                  </option>
                ))}
              </select>
            </label>
            <label>
              Amount
              <input type="number" min="0.01" step="0.01" value={amount}
                onChange={(event) => setAmount(event.target.value)} required />
            </label>
            <label>
              Purpose
              <textarea value={purpose} onChange={(event) => setPurpose(event.target.value)}
                minLength={3} maxLength={500} required />
            </label>
            <button type="submit" disabled={busy || !budgetId}>
              {busy ? "Processing…" : "Submit allocation request"}
            </button>
          </form>
        </section>
      )}

      <section className="workspace-panel">
        <h2>Fund allocation requests</h2>
        {summary.allocations.length === 0 ? <p>No allocation requests yet.</p> : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Purpose</th><th>Amount</th><th>Status</th><th>Requested</th>{canDecide && <th>Decision</th>}</tr>
              </thead>
              <tbody>
                {summary.allocations.map((item) => (
                  <tr key={item.id}>
                    <td>{item.purpose}</td>
                    <td>{money(item.amount, item.currency)}</td>
                    <td><span className={statusClass(item.status)}>{item.status}</span></td>
                    <td>{new Date(item.createdAt).toLocaleDateString()}</td>
                    {canDecide && (
                      <td>
                        {item.status === "PENDING" ? (
                          <div className="action-row">
                            <button type="button" disabled={busy}
                              onClick={() => void decideAllocation(item.id, "approve")}>Approve</button>
                            <button type="button" disabled={busy}
                              onClick={() => void decideAllocation(item.id, "reject")}>Reject</button>
                          </div>
                        ) : (item.decisionNote ?? "—")}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {canViewLedger && (
      <section className="workspace-panel">
        <h2>Ledger activity</h2>
        <p>Posted accounting entries. Each approved allocation is represented by a balanced journal.</p>
        {summary.ledgerEntries.length === 0 ? <p>No ledger entries have been posted yet.</p> : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Date</th><th>Description</th><th>Account</th><th>Direction</th><th>Amount</th><th>Journal</th></tr>
              </thead>
              <tbody>
                {summary.ledgerEntries.map((item) => (
                  <tr key={item.id}>
                    <td>{new Date(item.occurredAt).toLocaleString()}</td>
                    <td>{item.description}</td>
                    <td>{item.accountCode}</td>
                    <td>{item.direction}</td>
                    <td>{money(item.amount, item.currency)}</td>
                    <td>{item.journalId.slice(0, 10)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      )}
      <p className="muted-note">
        Allocation approval records an internal budget decision. It does not itself fund or
        restrict a payment-provider card.
      </p>
    </div>
  );
}
