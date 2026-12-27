"use client";

import { useEffect, useState } from "react";

export function InvitationAcceptance() {
  const [token, setToken] = useState("");
  const [message, setMessage] = useState("Checking invitation…");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;

    async function initialise() {
      const value = new URLSearchParams(window.location.search).get("token") ?? "";

      if (!active) return;
      setToken(value);

      if (!value) {
        setMessage("This invitation link is missing its token.");
        return;
      }

      try {
        const response = await fetch("/api/auth/me", { cache: "no-store" });
        if (!active) return;

        if (!response.ok) {
          setMessage(
            "Please sign in using the email address this invitation was sent to, then reopen this invitation link.",
          );
        } else {
          setMessage(
            "You are signed in. Accept the invitation to join the organisation.",
          );
        }
      } catch {
        if (active) {
          setMessage("Unable to check your sign-in status. Please try again.");
        }
      }
    }

    void initialise();

    return () => {
      active = false;
    };
  }, []);

  async function accept() {
    if (!token) return;

    setBusy(true);
    setMessage("Accepting invitation…");

    try {
      const response = await fetch("/api/organization/invitations/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        setMessage(data.error ?? "Invitation could not be accepted.");
        return;
      }

      setMessage(
        `You have joined ${data.organization?.name ?? "the organisation"}. You can now open your workspace.`,
      );
    } catch {
      setMessage("A network error occurred. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#090d09] px-5 py-12 text-white">
      <section className="w-full max-w-lg rounded-3xl border border-white/10 bg-white/[0.04] p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-lime-400">
          ZIK Technologies
        </p>
        <h1 className="mt-3 text-2xl font-bold">Join an organisation</h1>
        <p className="mt-3 text-sm leading-6 text-white/60">{message}</p>
        {token && (
          <button
            type="button"
            onClick={() => void accept()}
            disabled={busy}
            className="mt-6 w-full rounded-xl bg-lime-400 px-4 py-3 text-sm font-semibold text-black disabled:opacity-50"
          >
            {busy ? "Please wait…" : "Accept invitation"}
          </button>
        )}
        <p className="mt-6 text-xs text-white/35">
          Invitation tokens are single-use and expire after seven days. Your
          account email must match the invitation.
        </p>
      </section>
    </main>
  );
}
