"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Preview = { email: string; role: string; organization: string; expiresAt: string };
type Account = { authenticated: boolean; user?: { id: string; email: string; emailVerifiedAt: string | null } };

export function InvitationAcceptance() {
  const router = useRouter();
  const [token, setToken] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [account, setAccount] = useState<Account>({ authenticated: false });
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("Checking invitation…");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    async function initialise() {
      const value = new URLSearchParams(window.location.search).get("token") ?? "";
      if (!active) return;
      setToken(value);
      if (!value) { setMessage("This invitation link is missing its token."); return; }
      try {
        const [inviteResponse, accountResponse] = await Promise.all([
          fetch(`/api/organization/invitations/preview?token=${encodeURIComponent(value)}`, { cache: "no-store" }),
          fetch("/api/auth/me", { cache: "no-store" }),
        ]);
        const inviteData = await inviteResponse.json().catch(() => ({}));
        const accountData = await accountResponse.json().catch(() => ({}));
        if (!active) return;
        if (!inviteResponse.ok) { setMessage(inviteData.error ?? "This invitation is unavailable."); return; }
        setPreview(inviteData as Preview);
        setAccount(accountResponse.ok ? accountData as Account : { authenticated: false });
        setMessage("Invitation ready.");
      } catch { if (active) setMessage("Unable to load this invitation. Please retry."); }
    }
    void initialise();
    return () => { active = false; };
  }, []);

  async function submit(path: string, body: unknown) {
    setBusy(true); setMessage("Please wait…");
    try {
      const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { setMessage(data.error ?? "The request could not be completed."); return; }
      setMessage(data.message ?? "Request completed.");
    } catch { setMessage("A network error occurred. Please try again."); }
    finally { setBusy(false); }
  }

  async function accept() {
    setBusy(true); setMessage("Accepting invitation…");
    try {
      const response = await fetch("/api/organization/invitations/accept", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { setMessage(data.error ?? "Invitation could not be accepted."); return; }
      setMessage(`You have joined ${data.organization?.name ?? "the organisation"}. Opening your workspace…`);
      router.push("/dashboard");
    } catch { setMessage("A network error occurred. Please try again."); }
    finally { setBusy(false); }
  }

  const signedInWithCorrectEmail = Boolean(account.authenticated && account.user?.email.toLowerCase() === preview?.email.toLowerCase());
  const verified = Boolean(account.user?.emailVerifiedAt);

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#090d09] px-4 py-8 text-white sm:px-6">
      <section className="w-full max-w-xl rounded-3xl border border-white/10 bg-white/[0.04] p-5 shadow-2xl sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-lime-400">ZIK Technologies · CREWVAULT</p>
        <h1 className="mt-3 text-2xl font-bold sm:text-3xl">Join your organisation</h1>
        {preview && <div className="mt-5 rounded-2xl border border-lime-400/20 bg-lime-400/5 p-4">
          <p className="text-sm text-white/60">You&apos;re invited to join</p>
          <p className="mt-1 text-lg font-semibold text-white">{preview.organization}</p>
          <p className="mt-2 text-sm text-lime-300">{preview.role}</p>
          <p className="mt-2 break-all text-sm text-white/70">Work email: {preview.email}</p>
        </div>}
        <p role="status" className="mt-4 text-sm leading-6 text-white/70">{message}</p>
        {preview && !account.authenticated && <>
          <div className="mt-6 rounded-xl border border-amber-400/20 bg-amber-400/5 p-3 text-xs leading-5 text-amber-200">Use the invited work email shown above for your CREWVAULT account. Your phone&apos;s Google or browser account does not need to change. We&apos;ll send a separate verification email before activating membership.</div>
          <form className="mt-5 space-y-3" onSubmit={(event) => { event.preventDefault(); void submit("/api/organization/invitations/register", { token, name, password }); }}>
            <label className="block text-xs text-white/60">Your name<input className="mt-1 w-full rounded-xl border border-white/10 bg-[#101510] px-3 py-3 text-sm text-white outline-none focus:border-lime-400" autoComplete="name" minLength={2} maxLength={80} required value={name} onChange={(event) => setName(event.target.value)} /></label>
            <label className="block text-xs text-white/60">Create a password<input className="mt-1 w-full rounded-xl border border-white/10 bg-[#101510] px-3 py-3 text-sm text-white outline-none focus:border-lime-400" type="password" autoComplete="new-password" minLength={12} maxLength={128} required value={password} onChange={(event) => setPassword(event.target.value)} /></label>
            <button disabled={busy} className="w-full rounded-xl bg-lime-400 px-4 py-3 text-sm font-bold text-black disabled:opacity-50">{busy ? "Please wait…" : "Create employee account"}</button>
          </form>
          <p className="mt-4 text-center text-sm text-white/50">Already have an account? <Link className="text-lime-300 underline" href="/login">Sign in</Link>, then reopen this invitation.</p>
        </>}
        {preview && account.authenticated && !signedInWithCorrectEmail && <div className="mt-5 rounded-xl border border-amber-400/20 p-4 text-sm text-amber-200">You&apos;re signed in as {account.user?.email}. Sign out and sign in with the invited work email, then reopen this link.</div>}
        {preview && signedInWithCorrectEmail && !verified && <button disabled={busy} onClick={() => void submit("/api/organization/invitations/request-verification", { token })} className="mt-5 w-full rounded-xl bg-lime-400 px-4 py-3 text-sm font-bold text-black disabled:opacity-50">Send email verification</button>}
        {preview && signedInWithCorrectEmail && verified && <button disabled={busy} onClick={() => void accept()} className="mt-5 w-full rounded-xl bg-lime-400 px-4 py-3 text-sm font-bold text-black disabled:opacity-50">{busy ? "Please wait…" : "Accept invitation"}</button>}
        <p className="mt-6 text-xs leading-5 text-white/35">Invitation links expire after seven days. Membership is activated only after verifying the invited email. ZIK Technologies · BUILD WHAT’S NEXT.</p>
      </section>
    </main>
  );
}
