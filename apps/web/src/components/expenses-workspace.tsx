
"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

type Expense = {
  id: string;
  amount: string;
  currency: string;
  category: string;
  description: string;
  spentAt: string;
  status: string;
  createdAt: string;
  receiptFileName?: string | null;
  reviewNote?: string | null;
  decisionNote?: string | null;
};

type ApprovalEvent = {
  id: string;
  action: string;
  actorRole: string;
  previousStatus: string | null;
  newStatus: string;
  note: string | null;
  createdAt: string;
  actor?: { user?: { name?: string | null } };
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

function money(amount: string, currency: string) {
  return `${currency} ${Number(amount).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function ExpensesWorkspace() {
  const [organizationId, setOrganizationId] = useState("");
  const [role, setRole] = useState("");
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [historyExpenseId, setHistoryExpenseId] = useState("");
  const [history, setHistory] = useState<ApprovalEvent[]>([]);
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [category, setCategory] = useState("Transport");
  const [description, setDescription] = useState("");
  const [spentAt, setSpentAt] = useState(new Date().toISOString().slice(0, 10));
  const [receipt, setReceipt] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const canSubmit = role !== "VIEWER" && !!role;
  const canReview = ["OWNER", "ADMIN", "MANAGER", "FINANCE"].includes(role);
  const canDecide = ["OWNER", "FINANCE"].includes(role);

  const load = useCallback(async () => {
    try {
      const sessionResponse = await fetch("/api/auth/me", { cache: "no-store" });
      if (!sessionResponse.ok) throw new Error("Please sign in to access expenses.");
      const session = await sessionResponse.json() as Session;
      const membership = session.user?.memberships?.find((item) => item.status === "ACTIVE");
      const orgId = membership?.organizationId ?? membership?.organization?.id ?? "";
      if (!orgId) throw new Error("No active organization membership was found.");
      setOrganizationId(orgId);
      setRole(membership?.role ?? "");
      const response = await fetch(
        `/api/expenses?organizationId=${encodeURIComponent(orgId)}`,
        { cache: "no-store" },
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to load expenses.");
      setExpenses(data.expenses as Expense[]);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load expenses.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function submitExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!organizationId || !amount || !description.trim()) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const form = new FormData();
      form.set("organizationId", organizationId);
      form.set("amount", amount);
      form.set("currency", currency);
      form.set("category", category);
      form.set("description", description.trim());
      form.set("spentAt", new Date(`${spentAt}T12:00:00`).toISOString());
      if (receipt) form.set("receipt", receipt);

      const response = await fetch("/api/expenses", {
        method: "POST",
        headers: { "Idempotency-Key": crypto.randomUUID() },
        body: form,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Expense submission failed.");
      setNotice("Expense submitted for operational review.");
      setAmount("");
      setDescription("");
      setReceipt(null);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Expense submission failed.");
    } finally {
      setBusy(false);
    }
  }

  async function loadHistory(id: string) {
    setError("");
    setHistoryExpenseId(id);
    try {
      const response = await fetch(`/api/expenses/${encodeURIComponent(id)}/history?organizationId=${encodeURIComponent(organizationId)}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to load expense history.");
      setHistory(data.events as ApprovalEvent[]);
    } catch (cause) {
      setHistory([]);
      setError(cause instanceof Error ? cause.message : "Unable to load expense history.");
    }
  }

  async function updateExpense(id: string, action: "review" | "approve" | "reject") {
    const note = action === "reject"
      ? window.prompt("Reason for rejecting this expense:") ?? ""
      : action === "review"
        ? window.prompt("Optional review note:") ?? ""
        : "";
    if (action === "reject" && note.trim().length < 3) return;

    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/expenses", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationId,
          expenseId: id,
          action,
          note: note.trim(),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to update expense.");
      setNotice(action === "review" ? "Expense marked as reviewed." :
        action === "approve" ? "Expense financially approved." : "Expense rejected.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to update expense.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <section className="workspace-panel"><p>Loading expenses…</p></section>;

  return (
    <div className="workspace-content">
      <header className="page-heading">
        <div>
          <p className="eyebrow">ZIK TECHNOLOGIES · CREWVAULT</p>
          <h1>Expense management</h1>
          <p>Every expense recorded. Every decision accountable.</p>
        </div>
      </header>

      {error && <p className="form-error" role="alert">{error}</p>}
      {notice && <p className="form-success" role="status">{notice}</p>}

      {canSubmit && (
        <section className="workspace-panel">
          <h2>Submit an expense</h2>
          <p>Receipts are stored privately. Submission does not trigger a payment.</p>
          <form className="workspace-form" onSubmit={submitExpense}>
            <label>Amount
              <input type="number" min="0.01" step="0.01" required value={amount}
                onChange={(event) => setAmount(event.target.value)} />
            </label>
            <label>Currency
              <input value={currency} maxLength={3} required
                onChange={(event) => setCurrency(event.target.value.toUpperCase())} />
            </label>
            <label>Category
              <select value={category} onChange={(event) => setCategory(event.target.value)}>
                {["Transport", "Food", "Accommodation", "Supplies", "Equipment", "Utilities", "Other"].map((item) =>
                  <option key={item} value={item}>{item}</option>)}
              </select>
            </label>
            <label>Date incurred
              <input type="date" required value={spentAt}
                onChange={(event) => setSpentAt(event.target.value)} />
            </label>
            <label>Description
              <textarea minLength={3} maxLength={1000} required value={description}
                onChange={(event) => setDescription(event.target.value)} />
            </label>
            <label>Receipt (optional, PDF or image, maximum 10 MB)
              <input type="file" accept="application/pdf,image/png,image/jpeg,image/webp,text/plain"
                onChange={(event) => setReceipt(event.target.files?.[0] ?? null)} />
            </label>
            <button type="submit" disabled={busy || !amount || !description.trim()}>
              {busy ? "Submitting…" : "Submit expense"}
            </button>
          </form>
        </section>
      )}

      <section className="workspace-panel">
        <h2>Expense records</h2>
        {expenses.length === 0 ? <p>No expenses have been submitted.</p> : (
          <div className="table-wrap">
            <table>
              <thead><tr>
                <th>Date</th><th>Category / description</th><th>Amount</th>
                <th>Status</th><th>Receipt</th><th>Actions</th>
              </tr></thead>
              <tbody>
                {expenses.map((item) => (
                  <tr key={item.id}>
                    <td>{new Date(item.spentAt).toLocaleDateString()}</td>
                    <td><strong>{item.category}</strong><br />{item.description}</td>
                    <td>{money(item.amount, item.currency)}</td>
                    <td><span className={`status-${item.status.toLowerCase()}`}>{item.status}</span></td>
                    <td>{item.receiptFileName && role !== "VIEWER"
                      ? <a href={`/api/expenses/${encodeURIComponent(item.id)}/receipt`}>View receipt</a>
                      : "—"}</td>
                    <td>
                      {canReview && item.status === "SUBMITTED" && (
                        <button type="button" disabled={busy}
                          onClick={() => void updateExpense(item.id, "review")}>Mark reviewed</button>
                      )}
                      {canDecide && item.status === "REVIEWED" && (
                        <div className="action-row">
                          <button type="button" disabled={busy}
                            onClick={() => void updateExpense(item.id, "approve")}>Approve</button>
                          <button type="button" disabled={busy}
                            onClick={() => void updateExpense(item.id, "reject")}>Reject</button>
                        </div>
                      )}
                      {item.reviewNote && <small>Review: {item.reviewNote}</small>}
                      {item.decisionNote && <small>Decision: {item.decisionNote}</small>}
                      <button type="button" disabled={busy} onClick={() => void loadHistory(item.id)}>History</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {historyExpenseId && (
        <section className="workspace-panel">
          <div className="panel-heading"><h2>Approval history</h2><button type="button" onClick={() => { setHistoryExpenseId(""); setHistory([]); }}>Close</button></div>
          {history.length === 0 ? <p>No history events are available for this expense.</p> : (
            <ol>{history.map((event) => <li key={event.id}>
              <strong>{event.action}</strong> · {event.actor?.user?.name ?? event.actorRole} · {new Date(event.createdAt).toLocaleString()}
              {event.previousStatus && ` · ${event.previousStatus} → ${event.newStatus}`}
              {event.note && <p>{event.note}</p>}
            </li>)}</ol>
          )}
        </section>
      )}
    </div>
  );
}
