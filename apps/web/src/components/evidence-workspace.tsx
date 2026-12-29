"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

type Task = { id: string; title: string; status: string; dueAt: string | null };
type Evidence = {
  id: string; taskId: string | null; fileName: string; mimeType: string;
  sha256: string; status: string; assessmentNote: string | null; createdAt: string;
  task?: { id: string; title: string; assignedToId: string | null };
  uploader?: { user?: { name: string | null; email: string } };
};
type Session = { user?: { memberships?: Array<{ id: string; organizationId: string; role: string; status: string }> } };

export function EvidenceWorkspace() {
  const [organizationId, setOrganizationId] = useState("");
  const [role, setRole] = useState("");
  const [tasks, setTasks] = useState<Task[]>([]);
  const [evidence, setEvidence] = useState<Evidence[]>([]);
  const [taskId, setTaskId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const sessionResponse = await fetch("/api/auth/me", { cache: "no-store" });
      if (!sessionResponse.ok) throw new Error("Please sign in to access evidence.");
      const session = await sessionResponse.json() as Session;
      const membership = session.user?.memberships?.find((item) => item.status === "ACTIVE");
      if (!membership) throw new Error("No active organisation membership was found.");
      setOrganizationId(membership.organizationId);
      setRole(membership.role);

      const [taskResponse, evidenceResponse] = await Promise.all([
        fetch(`/api/tasks?organizationId=${encodeURIComponent(membership.organizationId)}`, { cache: "no-store" }),
        fetch(`/api/evidence?organizationId=${encodeURIComponent(membership.organizationId)}`, { cache: "no-store" }),
      ]);
      const [taskData, evidenceData] = await Promise.all([taskResponse.json(), evidenceResponse.json()]);
      if (!taskResponse.ok) throw new Error(taskData.error ?? "Unable to load tasks.");
      if (!evidenceResponse.ok) throw new Error(evidenceData.error ?? "Unable to load evidence.");
      setTasks(taskData.tasks ?? []);
      setEvidence(evidenceData.evidence ?? []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load evidence workspace.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    const start = async () => {
      await Promise.resolve();
      if (!cancelled) await load();
    };

    void start();
    return () => { cancelled = true; };
  }, [load]);

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || !taskId || !organizationId) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const form = new FormData();
      form.set("organizationId", organizationId);
      form.set("taskId", taskId);
      form.set("file", file);
      const response = await fetch("/api/evidence", { method: "POST", body: form });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Evidence upload failed.");
      setFile(null);
      setNotice("Evidence submitted and recorded in the audit trail.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Evidence upload failed.");
    } finally { setBusy(false); }
  }

  async function review(item: Evidence, status: "ACCEPTED" | "REJECTED") {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/evidence", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationId, evidenceId: item.id, status,
          assessmentNote: note.trim() || null,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Evidence review failed.");
      setNote("");
      setNotice(`Evidence ${status.toLowerCase()}.`);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Evidence review failed.");
    } finally { setBusy(false); }
  }

  if (loading) return <div className="page-container"><p className="page-description">Loading evidence workspace…</p></div>;

  const canSubmit = role === "EMPLOYEE";
  const canReview = role === "OWNER" || role === "MANAGER";

  return (
    <div className="page-container">
      <div className="page-heading">
        <div>
          <p className="eyebrow">ZIK CREWVAULT / ACCOUNTABILITY</p>
          <h1>Evidence center<span className="lime-period">.</span></h1>
          <p className="page-description">Task evidence, file integrity and accountable review.</p>
        </div>
      </div>
      {error && <div role="alert" className="content-panel">{error}</div>}
      {notice && <div role="status" className="content-panel">{notice}</div>}

      {canSubmit && (
        <section className="content-panel">
          <div className="panel-heading"><div><p className="eyebrow">EMPLOYEE SUBMISSION</p><h2>Upload task evidence</h2></div></div>
          <p className="panel-description">Only your assigned tasks are available. Accepted formats: PDF, PNG, JPEG, WebP and plain text. Maximum size: 10 MB.</p>
          <form onSubmit={upload} className="grid gap-4 md:grid-cols-2">
            <label className="grid gap-2">
              <span>Assigned task</span>
              <select required value={taskId} onChange={(event) => setTaskId(event.target.value)} className="form-input">
                <option value="">Select an assigned task</option>
                {tasks.filter((task) => !["COMPLETED", "CANCELLED"].includes(task.status)).map((task) => <option key={task.id} value={task.id}>{task.title}</option>)}
              </select>
            </label>
            <label className="grid gap-2">
              <span>Evidence file</span>
              <input required type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,application/pdf,image/png,image/jpeg,image/webp,text/plain" onChange={(event) => setFile(event.target.files?.[0] ?? null)} className="form-input" />
            </label>
            <div className="md:col-span-2"><button disabled={busy || !file || !taskId} className="primary-button">{busy ? "Uploading…" : "Submit evidence"}</button></div>
          </form>
        </section>
      )}

      <section className="grid gap-4">
        {evidence.length === 0 && <div className="content-panel"><h2>No evidence submitted yet</h2><p className="panel-description">Task submissions will appear here with their review status and file-integrity hash.</p></div>}
        {evidence.map((item) => (
          <article key={item.id} className="content-panel">
            <div className="panel-heading">
              <div><p className="eyebrow">{item.task?.title ?? "TASK EVIDENCE"}</p><h2>{item.fileName}</h2></div>
              <span className={item.status === "ACCEPTED" ? "status-approved" : item.status === "REJECTED" ? "status-danger" : "status-pending"}>{item.status}</span>
            </div>
            <p className="panel-description">{item.mimeType} · {new Date(item.createdAt).toLocaleString()}</p>
            <p className="panel-description break-all">SHA-256: {item.sha256}</p>
            {item.assessmentNote && <p className="panel-description">Review note: {item.assessmentNote}</p>}
            <a className="text-link" href={`/api/evidence/${encodeURIComponent(item.id)}/file`}>Download private evidence ↗</a>
            {canReview && !["ACCEPTED", "REJECTED"].includes(item.status) && (
              <div className="mt-4 grid gap-3">
                <label className="grid gap-2"><span>Review note (optional)</span><input value={note} onChange={(event) => setNote(event.target.value)} maxLength={1000} className="form-input" /></label>
                <div className="flex flex-wrap gap-2">
                  <button disabled={busy} onClick={() => void review(item, "ACCEPTED")} className="primary-button">Accept evidence</button>
                  <button disabled={busy} onClick={() => void review(item, "REJECTED")} className="secondary-button">Reject evidence</button>
                </div>
              </div>
            )}
          </article>
        ))}
      </section>
      <div className="page-bottom-note"><span className="status-dot" />Evidence files are stored privately and served only after organisation-level access checks.</div>
    </div>
  );
}
