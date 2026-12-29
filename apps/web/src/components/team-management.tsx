"use client";

import { useCallback, useEffect, useState } from "react";

type Member = {
  id: string;
  role: string;
  status: string;
  joinedAt: string | null;
  user: { id: string; name: string; email: string };
};

type Invitation = {
  id: string;
  email: string;
  role: string;
  expiresAt: string;
  createdAt: string;
  deliveryStatus?: string;
  deliveredAt?: string | null;
  deliveryError?: string | null;
};

const roles = ["ADMIN", "MANAGER", "FINANCE", "EMPLOYEE", "VIEWER"];
const statuses = ["ACTIVE", "SUSPENDED"];

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error ?? `Request failed (${response.status})`);
  }
  return data as T;
}

const panel = "rounded-2xl border border-white/10 bg-white/[0.035] p-5";
const field = "w-full rounded-xl border border-white/10 bg-[#101510] px-3 py-2.5 text-sm text-white outline-none focus:border-lime-400";
const action = "rounded-xl bg-lime-400 px-4 py-2.5 text-sm font-semibold text-black transition hover:bg-lime-300 disabled:opacity-50";
const secondary = "rounded-xl border border-white/15 px-3 py-2 text-sm text-white hover:bg-white/10 disabled:opacity-50";

export function TeamManagement() {
  const [organizationId, setOrganizationId] = useState("");
  const [myRole, setMyRole] = useState("");
  const [organization, setOrganization] = useState<{ id: string; name: string; currency: string } | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [name, setName] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [email, setEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("EMPLOYEE");
  const [inviteUrl, setInviteUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const canManage = myRole === "OWNER" || myRole === "ADMIN";
  const isOwner = myRole === "OWNER";

  const load = useCallback(async (id: string) => {
    const [orgData, memberData, invitationData] = await Promise.all([
      request<{ organization: { id: string; name: string; currency: string } }>(
        `/api/organization?organizationId=${encodeURIComponent(id)}`,
      ),
      request<{ members: Member[] }>(
        `/api/organization/members?organizationId=${encodeURIComponent(id)}`,
      ),
      request<{ invitations: Invitation[] }>(
        `/api/organization/invitations?organizationId=${encodeURIComponent(id)}`,
      ),
    ]);

    setOrganization(orgData.organization);
    setName(orgData.organization.name);
    setCurrency(orgData.organization.currency);
    setMembers(memberData.members);
    setInvitations(invitationData.invitations);
  }, []);

  useEffect(() => {
    let active = true;

    async function initialise() {
      try {
        const data = await request<{
          authenticated: boolean;
          user?: {
            memberships?: Array<{
              id: string;
              role: string;
              status: string;
              organization: {
                id: string;
                name: string;
                currency: string;
              };
            }>;
          };
        }>("/api/auth/me");

        const membership = data.user?.memberships?.find(
          (item) => item.status === "ACTIVE" && item.organization?.id,
        );

        if (!membership) {
          throw new Error("No active organisation membership was found for this account.");
        }
        if (!active) return;

        const activeOrganizationId = membership.organization.id;
        setOrganizationId(activeOrganizationId);
        setMyRole(membership.role);
        await load(activeOrganizationId);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Unable to load your organisation.");
      } finally {
        if (active) setLoading(false);
      }
    }

    void initialise();
    return () => { active = false; };
  }, [load]);

  async function refresh() {
    if (organizationId) await load(organizationId);
  }

  async function createInvitation(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    setInviteUrl("");

    try {
      const data = await request<{ invitationUrl: string; delivery: string }>(
        "/api/organization/invitations",
        {
          method: "POST",
          body: JSON.stringify({ organizationId, email, role: inviteRole }),
        },
      );
      setInviteUrl(data.invitationUrl);
      setEmail("");
      setNotice(data.delivery === "SENT" ? "Invitation created and sent to the invited work email. Keep the link as a fallback." : data.delivery === "NOT_CONFIGURED" ? "Invitation created. Email delivery is not configured; copy and send the link securely." : "Invitation created, but email delivery failed. Copy and send the link securely.");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invitation failed.");
    } finally {
      setBusy(false);
    }
  }

  async function updateMember(member: Member, changes: { role?: string; status?: string }) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await request("/api/organization/members", {
        method: "PATCH",
        body: JSON.stringify({
          organizationId,
          membershipId: member.id,
          ...changes,
        }),
      });
      setNotice("Member updated.");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Member update failed.");
    } finally {
      setBusy(false);
    }
  }

  async function removeMember(member: Member) {
    if (!window.confirm(`Remove ${member.user.email} from this organisation?`)) return;
    setBusy(true);
    setError("");
    try {
      await request(
        `/api/organization/members?organizationId=${encodeURIComponent(organizationId)}&membershipId=${encodeURIComponent(member.id)}`,
        { method: "DELETE" },
      );
      setNotice("Member removed.");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Member removal failed.");
    } finally {
      setBusy(false);
    }
  }

  async function revokeInvitation(invitation: Invitation) {
    if (!window.confirm(`Revoke the invitation for ${invitation.email}?`)) return;
    setBusy(true);
    setError("");
    try {
      await request(
        `/api/organization/invitations?organizationId=${encodeURIComponent(organizationId)}&invitationId=${encodeURIComponent(invitation.id)}`,
        { method: "DELETE" },
      );
      setNotice("Invitation revoked.");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Revocation failed.");
    } finally {
      setBusy(false);
    }
  }

  async function saveOrganization(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await request("/api/organization", {
        method: "PATCH",
        body: JSON.stringify({ organizationId, name, currency }),
      });
      setNotice("Organisation settings saved.");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Settings update failed.");
    } finally {
      setBusy(false);
    }
  }

  async function copyInvitation() {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setNotice("Invitation link copied.");
    } catch {
      setNotice("Copy the invitation URL from the field below.");
    }
  }

  if (loading) return <div className="p-8 text-sm text-white/60">Loading organisation workspace…</div>;

  if (error && !organization) {
    return <div className="rounded-2xl border border-red-400/20 bg-red-400/5 p-6 text-sm text-red-300">{error}</div>;
  }

  if (!canManage) {
    return (
      <section className={panel}>
        <h2 className="text-lg font-semibold text-white">Team access</h2>
        <p className="mt-2 text-sm text-white/60">
          Team administration is restricted to the organisation owner and delegated administrators.
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-lime-400">ZIK Technologies / CREWVAULT</p>
          <h1 className="mt-2 text-3xl font-bold text-white">Organisation & Team</h1>
          <p className="mt-2 text-sm text-white/55">Manage access, responsibilities and organisation settings.</p>
        </div>
        <span className="rounded-full border border-lime-400/20 bg-lime-400/10 px-3 py-1.5 text-xs font-semibold text-lime-300">
          {myRole}
        </span>
      </header>

      {error && <p role="alert" className="rounded-xl border border-red-400/20 bg-red-400/5 p-3 text-sm text-red-300">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-lime-400/20 bg-lime-400/5 p-3 text-sm text-lime-200">{notice}</p>}

      <section className={panel}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold text-white">Team members</h2>
            <p className="mt-1 text-xs text-white/50">{members.length} membership records</p>
          </div>
          <button className={secondary} onClick={() => void refresh()} disabled={busy}>Refresh</button>
        </div>

        <div className="mt-5 space-y-3">
          {members.map((member) => (
            <div key={member.id} className="flex flex-col gap-3 rounded-xl border border-white/10 p-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">{member.user.name}</p>
                <p className="truncate text-xs text-white/50">{member.user.email}</p>
                <p className="mt-1 text-[11px] text-white/35">{member.status} · {member.role}</p>
              </div>

              {member.role === "OWNER" ? (
                <span className="text-xs font-semibold text-lime-300">Original owner · Protected</span>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  {isOwner && (
                    <select
                      className={field + " w-auto"}
                      value={member.role}
                      disabled={busy}
                      onChange={(event) => void updateMember(member, { role: event.target.value })}
                      aria-label={`Role for ${member.user.email}`}
                    >
                      {roles.map((role) => <option key={role} value={role}>{role}</option>)}
                    </select>
                  )}
                  <select
                    className={field + " w-auto"}
                    value={member.status}
                    disabled={busy}
                    onChange={(event) => void updateMember(member, { status: event.target.value })}
                    aria-label={`Status for ${member.user.email}`}
                  >
                    {statuses.map((status) => <option key={status} value={status}>{status}</option>)}
                  </select>
                  <button className={secondary} disabled={busy} onClick={() => void removeMember(member)}>Remove</button>
                </div>
              )}
            </div>
          ))}
          {members.length === 0 && <p className="py-6 text-center text-sm text-white/40">No team members found.</p>}
        </div>
      </section>

      <section className={panel}>
        <h2 className="font-semibold text-white">Invite a team member</h2>
        <p className="mt-1 text-xs text-white/50">Invitation links expire after seven days. We email the invited work address automatically when delivery is configured. Recipients verify that address before joining.</p>

        <form onSubmit={createInvitation} className="mt-4 grid gap-3 md:grid-cols-[1fr_190px_auto]">
          <input className={field} type="email" required maxLength={254} placeholder="person@example.com" value={email} onChange={(event) => setEmail(event.target.value)} />
          <select className={field} value={inviteRole} onChange={(event) => setInviteRole(event.target.value)}>
            {roles.filter((role) => isOwner || role !== "ADMIN").map((role) => <option key={role} value={role}>{role}</option>)}
          </select>
          <button className={action} disabled={busy}>Create invitation</button>
        </form>

        {inviteUrl && (
          <div className="mt-4 space-y-2">
            <label className="text-xs text-white/60">One-time invitation link</label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input className={field} readOnly value={inviteUrl} />
              <button className={action} type="button" onClick={() => void copyInvitation()}>Copy link</button>
            </div>
            <p className="text-xs text-amber-300">Email delivery is not configured. Send this link securely to the intended recipient.</p>
          </div>
        )}
      </section>

      <section className={panel}>
        <h2 className="font-semibold text-white">Pending invitations</h2>
        <div className="mt-4 space-y-3">
          {invitations.map((invitation) => (
            <div key={invitation.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 p-3">
              <div>
                <p className="text-sm text-white">{invitation.email}</p>
                <p className="mt-1 text-xs text-white/45">{invitation.role} · Expires {new Date(invitation.expiresAt).toLocaleDateString()}</p><p className="mt-1 text-xs text-lime-300">Email: {invitation.deliveryStatus ?? "UNKNOWN"}</p>
              </div>
              <button className={secondary} disabled={busy} onClick={() => void revokeInvitation(invitation)}>Revoke</button>
            </div>
          ))}
          {invitations.length === 0 && <p className="text-sm text-white/40">No pending invitations.</p>}
        </div>
      </section>

      {isOwner && (
        <section className={panel}>
          <h2 className="font-semibold text-white">Organisation settings</h2>
          <p className="mt-1 text-xs text-white/50">Only the original owner can change these settings.</p>
          <form onSubmit={saveOrganization} className="mt-4 grid gap-3 md:grid-cols-[1fr_180px_auto]">
            <input className={field} required minLength={2} maxLength={100} value={name} onChange={(event) => setName(event.target.value)} aria-label="Organisation name" />
            <input className={field} required minLength={3} maxLength={3} pattern="[A-Za-z]{3}" value={currency} onChange={(event) => setCurrency(event.target.value.toUpperCase())} aria-label="Currency code" />
            <button className={action} disabled={busy}>Save settings</button>
          </form>
        </section>
      )}

      <footer className="text-xs text-white/35">Financial accountability beyond the transaction. · BUILD WHAT’S NEXT.</footer>
    </div>
  );
}
