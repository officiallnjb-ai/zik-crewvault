"use client";

import { useEffect, useState } from "react";

type Mode = "intelligence" | "reports" | "audit";
type Payload = Record<string, unknown>;

export function DataWorkspace({ mode }: { mode: Mode }) {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const title = mode === "intelligence" ? "Accountability intelligence" : mode === "reports" ? "Reports & performance" : "Audit trail";

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const sessionResponse = await fetch("/api/auth/me", { cache: "no-store" });
        if (!sessionResponse.ok) throw new Error("Please sign in to continue.");
        const session = await sessionResponse.json();
        const membership = session.user?.memberships?.find((item: { status: string }) => item.status === "ACTIVE");
        const organizationId = membership?.organizationId ?? membership?.organization?.id;
        if (!organizationId) throw new Error("No active organization membership was found.");
        const response = await fetch(`/api/${mode}?organizationId=${encodeURIComponent(organizationId)}`, { cache: "no-store" });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? `Unable to load ${mode}.`);
        if (active) setData(result);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Unable to load workspace data.");
      } finally { if (active) setLoading(false); }
    }
    void load();
    return () => { active = false; };
  }, [mode]);

  return <div className="workspace-content">
    <header className="page-heading"><div><p className="eyebrow">ZIK TECHNOLOGIES · CREWVAULT</p><h1>{title}</h1><p>Recorded operational data, explainable indicators and accountable decisions.</p></div></header>
    {loading && <section className="workspace-panel"><p>Loading {mode}…</p></section>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {!loading && data && mode === "intelligence" && <section className="workspace-panel"><h2>Explainable signals</h2><p>{String(data.methodology ?? "")}</p><div className="stats-grid">{((data.signals as Array<Record<string, unknown>>) ?? []).map((signal) => <article className="stat-card" key={String(signal.key)}><span>{String(signal.severity).toUpperCase()}</span><strong>{String(signal.count)}</strong><h3>{String(signal.title)}</h3><p>{String(signal.explanation)}</p><small>{String(signal.recommendedAction)}</small></article>)}</div></section>}
    {!loading && data && mode === "reports" && <section className="workspace-panel"><h2>Organization activity summary</h2><div className="stats-grid"><article className="stat-card"><span>Projects</span><strong>{String(data.projects ?? 0)}</strong></article><article className="stat-card"><span>Transactions</span><strong>{String(data.transactions ?? 0)}</strong></article></div>{(["tasks", "budgets", "allocations", "expenses", "evidence"] as const).map((key) => <div key={key}><h3>{key[0].toUpperCase() + key.slice(1)}</h3><pre className="data-summary">{JSON.stringify(data[key] ?? [], null, 2)}</pre></div>)}</section>}
    {!loading && data && mode === "audit" && <section className="workspace-panel"><h2>Latest recorded actions</h2>{((data.events as Array<Record<string, unknown>>) ?? []).length === 0 ? <p>No audit events have been recorded yet.</p> : <div className="table-wrap"><table><thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Record</th></tr></thead><tbody>{((data.events as Array<Record<string, unknown>>) ?? []).map((event) => { const actor = event.actor as Record<string, unknown> | null; const user = actor?.user as Record<string, unknown> | null; return <tr key={String(event.id)}><td>{new Date(String(event.createdAt)).toLocaleString()}</td><td>{String(user?.name ?? user?.email ?? "System")}</td><td>{String(event.action)}</td><td>{String(event.entityType)} · {String(event.entityId)}</td></tr>; })}</tbody></table></div>}</section>}
  </div>;
}
