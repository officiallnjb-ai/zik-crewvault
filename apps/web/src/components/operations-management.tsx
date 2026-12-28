"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

type Member = {
  id: string;
  role: string;
  status: string;
  user?: { name: string | null; email: string };
};

type Project = {
  id: string;
  name: string;
  description: string | null;
  status: string;
  startDate: string | null;
  endDate: string | null;
  _count?: { tasks: number; budgets: number };
};

type Budget = {
  id: string;
  projectId: string | null;
  name: string;
  amount: string;
  currency: string;
  status: string;
  project?: { id: string; name: string } | null;
};

type Task = {
  id: string;
  projectId: string;
  budgetId: string | null;
  assignedToId: string | null;
  title: string;
  description: string | null;
  status: string;
  budgetAmount: string | null;
  currency: string;
  dueAt: string | null;
  project?: { id: string; name: string };
  budget?: { id: string; name: string } | null;
  assignee?: Member | null;
};

type SessionData = {
  user?: {
    memberships?: Array<{
      id: string;
      organizationId?: string;
      organization?: { id: string; name: string };
      role: string;
      status: string;
    }>;
  };
};

type Kind = "projects" | "budgets" | "tasks";

function money(amount: string | number, currency: string) {
  return `${currency} ${Number(amount).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
}

function statusClass(status: string) {
  if (["ACTIVE", "COMPLETED", "APPROVED"].includes(status)) return "status-approved";
  if (["SUBMITTED", "DRAFT", "PLANNING", "PENDING"].includes(status)) return "status-pending";
  if (["BLOCKED", "CANCELLED", "REJECTED", "CLOSED"].includes(status)) return "status-danger";
  return "status-neutral";
}

export function OperationsManagement({ kind }: { kind: Kind }) {
  const [organizationId, setOrganizationId] = useState("");
  const [role, setRole] = useState("");
  const [projects, setProjects] = useState<Project[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [projectId, setProjectId] = useState("");
  const [budgetId, setBudgetId] = useState("");
  const [assignedToId, setAssignedToId] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [dueAt, setDueAt] = useState("");

  const canCreate = ["OWNER", "ADMIN", "MANAGER"].includes(role);
  const canApprove = role === "OWNER";
  const canReview = ["OWNER", "MANAGER"].includes(role);
  const canAssign = ["OWNER", "ADMIN", "MANAGER"].includes(role);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/auth/me", { cache: "no-store" });
      if (!response.ok) throw new Error("Please sign in to access this workspace.");
      const session = await response.json() as SessionData;
      setError("");
      const membership = session.user?.memberships?.find((item) => item.status === "ACTIVE");
      const orgId = membership?.organizationId ?? membership?.organization?.id ?? "";
      if (!orgId) throw new Error("No active organisation membership was found.");

      setOrganizationId(orgId);
      setRole(membership?.role ?? "");

      const requests: Promise<Response>[] = [];
      if (kind === "projects") requests.push(fetch(`/api/projects?organizationId=${encodeURIComponent(orgId)}`));
      if (kind === "budgets") {
        requests.push(fetch(`/api/budgets?organizationId=${encodeURIComponent(orgId)}`));
        requests.push(fetch(`/api/projects?organizationId=${encodeURIComponent(orgId)}`));
      }
      if (kind === "tasks") {
        requests.push(fetch(`/api/tasks?organizationId=${encodeURIComponent(orgId)}`));
        requests.push(fetch(`/api/projects?organizationId=${encodeURIComponent(orgId)}`));
        requests.push(fetch(`/api/organization/members?organizationId=${encodeURIComponent(orgId)}`));
        requests.push(fetch(`/api/budgets?organizationId=${encodeURIComponent(orgId)}`));
      }

      const responses = await Promise.all(requests);
      const payloads = await Promise.all(responses.map(async (item) => {
        const data = await item.json();
        if (!item.ok) throw new Error(data.error ?? "Unable to load workspace data.");
        return data;
      }));

      if (kind === "projects") setProjects(payloads[0].projects ?? []);
      if (kind === "budgets") {
        setBudgets(payloads[0].budgets ?? []);
        setProjects(payloads[1].projects ?? []);
      }
      if (kind === "tasks") {
        setTasks(payloads[0].tasks ?? []);
        setProjects(payloads[1].projects ?? []);
        setMembers(payloads[2].members ?? []);
        setBudgets(payloads[3].budgets ?? []);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load workspace.");
    } finally {
      setLoading(false);
    }
  }, [kind]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);

    return () => window.clearTimeout(timer);
  }, [load]);

  async function send(path: string, method: "POST" | "PATCH", payload: Record<string, unknown>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(path, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "The operation failed.");
      setNotice("Changes saved successfully.");
      setName("");
      setDescription("");
      setAmount("");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The operation failed.");
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!organizationId) return;

    if (kind === "projects") {
      void send("/api/projects", "POST", {
        organizationId, name, description: description || undefined,
      });
    } else if (kind === "budgets") {
      void send("/api/budgets", "POST", {
        organizationId,
        projectId: projectId || null,
        name,
        amount: Number(amount),
        currency,
      });
    } else {
      void send("/api/tasks", "POST", {
        organizationId,
        projectId,
        budgetId: budgetId || null,
        assignedToId: assignedToId || null,
        title: name,
        description: description || undefined,
        budgetAmount: amount ? Number(amount) : null,
        currency,
        dueAt: dueAt ? new Date(dueAt).toISOString() : null,
      });
    }
  }

  function updateProject(id: string, action: "approve" | "status", status?: string) {
    void send("/api/projects", "PATCH", { organizationId, projectId: id, action, ...(status ? { status } : {}) });
  }

  function updateBudget(id: string, action: "approve" | "close") {
    void send("/api/budgets", "PATCH", { organizationId, budgetId: id, action });
  }

  function updateTask(id: string, action: "review" | "employee_update", status: string) {
    void send("/api/tasks", "PATCH", { organizationId, taskId: id, action, status });
  }

  const heading = kind === "projects" ? "Project portfolio" : kind === "budgets" ? "Budget control" : "Task operations";
  const subtitle = kind === "projects"
    ? "Create projects, establish ownership and control project approval."
    : kind === "budgets"
      ? "Create funding plans, monitor approved budgets and control budget status."
      : "Assign work, set deadlines and track execution through manager review.";

  if (loading) return <div className="page-container"><p className="page-description">Loading CREWVAULT operations…</p></div>;

  return (
    <div className="page-container">
      <div className="page-heading">
        <div>
          <p className="eyebrow">ZIK CREWVAULT / OPERATIONS</p>
          <h1>{heading}<span className="lime-period">.</span></h1>
          <p className="page-description">{subtitle}</p>
        </div>
      </div>

      {error && <div role="alert" className="content-panel">{error}</div>}
      {notice && <div role="status" className="content-panel">{notice}</div>}

      {canCreate && (
        <section className="content-panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">NEW RECORD</p>
              <h2>{kind === "projects" ? "Create a project" : kind === "budgets" ? "Create a budget" : "Create a task"}</h2>
            </div>
          </div>
          <form onSubmit={submit} className="grid gap-4 md:grid-cols-2">
            <label className="grid gap-2">
              <span>{kind === "tasks" ? "Task title" : "Name"}</span>
              <input required minLength={2} maxLength={kind === "tasks" ? 160 : 100} value={name} onChange={(e) => setName(e.target.value)} className="form-input" placeholder={kind === "projects" ? "e.g. Lagos office launch" : kind === "budgets" ? "e.g. Campaign budget" : "e.g. Print 500 flyers"} />
            </label>

            {kind !== "budgets" && (
              <label className="grid gap-2">
                <span>Description</span>
                <input value={description} onChange={(e) => setDescription(e.target.value)} className="form-input" placeholder="Describe the work or project" />
              </label>
            )}

            {kind === "budgets" && (
              <>
                <label className="grid gap-2">
                  <span>Project (optional)</span>
                  <select value={projectId} onChange={(e) => setProjectId(e.target.value)} className="form-input">
                    <option value="">Organisation-wide budget</option>
                    {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </label>
                <label className="grid gap-2">
                  <span>Budget amount</span>
                  <input required type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className="form-input" />
                </label>
                <label className="grid gap-2">
                  <span>Currency</span>
                  <select value={currency} onChange={(e) => setCurrency(e.target.value)} className="form-input">
                    <option value="USD">USD</option><option value="NGN">NGN</option><option value="EUR">EUR</option><option value="GBP">GBP</option>
                  </select>
                </label>
              </>
            )}

            {kind === "tasks" && (
              <>
                <label className="grid gap-2">
                  <span>Project</span>
                  <select required value={projectId} onChange={(e) => setProjectId(e.target.value)} className="form-input">
                    <option value="">Select project</option>
                    {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </label>
                <label className="grid gap-2">
                  <span>Active project budget (optional)</span>
                  <select value={budgetId} onChange={(e) => setBudgetId(e.target.value)} className="form-input">
                    <option value="">No budget attached</option>
                    {budgets.filter((b) => b.status === "ACTIVE" && (!b.projectId || b.projectId === projectId)).map((b) => <option key={b.id} value={b.id}>{b.name} — {money(b.amount, b.currency)}</option>)}
                  </select>
                </label>
                {canAssign && (
                  <label className="grid gap-2">
                    <span>Assign employee</span>
                    <select value={assignedToId} onChange={(e) => setAssignedToId(e.target.value)} className="form-input">
                      <option value="">Unassigned</option>
                      {members.filter((m) => m.role === "EMPLOYEE" && m.status === "ACTIVE").map((m) => <option key={m.id} value={m.id}>{m.user?.name || m.user?.email || m.id}</option>)}
                    </select>
                  </label>
                )}
                <label className="grid gap-2">
                  <span>Task budget amount (optional)</span>
                  <input type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className="form-input" />
                </label>
                <label className="grid gap-2">
                  <span>Currency</span>
                  <select value={currency} onChange={(e) => setCurrency(e.target.value)} className="form-input">
                    <option value="USD">USD</option><option value="NGN">NGN</option><option value="EUR">EUR</option><option value="GBP">GBP</option>
                  </select>
                </label>
                <label className="grid gap-2">
                  <span>Due date</span>
                  <input type="date" value={dueAt} onChange={(e) => setDueAt(e.target.value)} className="form-input" />
                </label>
              </>
            )}

            <div className="md:col-span-2">
              <button className="primary-button" disabled={busy || (kind === "tasks" && !projectId)}>
                {busy ? "Saving…" : kind === "projects" ? "Create project" : kind === "budgets" ? "Create draft budget" : "Create task"}
              </button>
            </div>
          </form>
        </section>
      )}

      {kind === "projects" && (
        <section className="grid gap-4">
          {projects.length === 0 && <div className="content-panel"><h2>No projects yet</h2><p className="panel-description">Create your first project to start organising work and budgets.</p></div>}
          {projects.map((p) => (
            <article key={p.id} className="content-panel">
              <div className="panel-heading">
                <div><p className="eyebrow">PROJECT</p><h2>{p.name}</h2></div>
                <span className={statusClass(p.status)}>{p.status.replaceAll("_", " ")}</span>
              </div>
              {p.description && <p className="panel-description">{p.description}</p>}
              <div className="flex flex-wrap gap-4 text-sm">
                <span>{p._count?.tasks ?? 0} tasks</span><span>{p._count?.budgets ?? 0} budgets</span>
              </div>
              {p.status === "PLANNING" && canApprove && <button disabled={busy} onClick={() => updateProject(p.id, "approve")} className="primary-button mt-4">Approve project</button>}
              {p.status === "ACTIVE" && canApprove && <button disabled={busy} onClick={() => updateProject(p.id, "status", "ON_HOLD")} className="secondary-button mt-4">Put on hold</button>}
            </article>
          ))}
        </section>
      )}

      {kind === "budgets" && (
        <section className="grid gap-4">
          {budgets.length === 0 && <div className="content-panel"><h2>No budgets yet</h2><p className="panel-description">Create a draft budget and submit it for owner approval.</p></div>}
          {budgets.map((b) => (
            <article key={b.id} className="content-panel">
              <div className="panel-heading">
                <div><p className="eyebrow">BUDGET</p><h2>{b.name}</h2></div>
                <span className={statusClass(b.status)}>{b.status}</span>
              </div>
              <strong className="stat-value">{money(b.amount, b.currency)}</strong>
              <p className="panel-description">{b.project?.name ?? "Organisation-wide budget"}</p>
              {b.status === "DRAFT" && canApprove && <button disabled={busy} onClick={() => updateBudget(b.id, "approve")} className="primary-button mt-4">Approve budget</button>}
              {b.status === "ACTIVE" && canApprove && <button disabled={busy} onClick={() => updateBudget(b.id, "close")} className="secondary-button mt-4">Close budget</button>}
            </article>
          ))}
        </section>
      )}

      {kind === "tasks" && (
        <section className="grid gap-4">
          {tasks.length === 0 && <div className="content-panel"><h2>No tasks yet</h2><p className="panel-description">Create a task and assign it to an employee.</p></div>}
          {tasks.map((t) => (
            <article key={t.id} className="content-panel">
              <div className="panel-heading">
                <div><p className="eyebrow">{t.project?.name ?? "PROJECT TASK"}</p><h2>{t.title}</h2></div>
                <span className={statusClass(t.status)}>{t.status.replaceAll("_", " ")}</span>
              </div>
              {t.description && <p className="panel-description">{t.description}</p>}
              <div className="flex flex-wrap gap-4 text-sm">
                <span>Assignee: {t.assignee?.user?.name ?? t.assignee?.user?.email ?? "Unassigned"}</span>
                {t.budgetAmount && <span>Task budget: {money(t.budgetAmount, t.currency)}</span>}
                {t.dueAt && <span>Due: {new Date(t.dueAt).toLocaleDateString()}</span>}
              </div>
              {role === "EMPLOYEE" && t.status !== "COMPLETED" && t.status !== "CANCELLED" && (
                <div className="mt-4 flex flex-wrap gap-2">
                  {t.status === "TODO" && <button disabled={busy} onClick={() => updateTask(t.id, "employee_update", "IN_PROGRESS")} className="secondary-button">Start task</button>}
                  {["TODO", "IN_PROGRESS", "BLOCKED"].includes(t.status) && <button disabled={busy} onClick={() => updateTask(t.id, "employee_update", "SUBMITTED")} className="primary-button">Submit for review</button>}
                </div>
              )}
              {canReview && t.status === "SUBMITTED" && (
                <div className="mt-4 flex flex-wrap gap-2">
                  <button disabled={busy} onClick={() => updateTask(t.id, "review", "COMPLETED")} className="primary-button">Approve completion</button>
                  <button disabled={busy} onClick={() => updateTask(t.id, "review", "BLOCKED")} className="secondary-button">Request corrections</button>
                </div>
              )}
            </article>
          ))}
        </section>
      )}

      <div className="page-bottom-note">
        <span className="status-dot" />
        All project, budget and task changes are organisation-scoped and recorded in the audit trail.
      </div>
    </div>
  );
}
