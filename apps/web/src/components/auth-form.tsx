"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [organizationName, setOrganizationName] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");

    try {
      const response = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(
          mode === "login"
            ? { email, password }
            : { name, email, password, organizationName }
        ),
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        setError(result.error || "Authentication failed. Please try again.");
        return;
      }

      router.replace("/dashboard");
      router.refresh();
    } catch {
      setError("Unable to connect. Please check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-screen">
      <section className="auth-card">
        <Link href="/" className="auth-brand">
          <span className="auth-brand-mark">Z</span>
          <span>
            <strong>ZIK TECHNOLOGIES</strong>
            <small>BUILD WHAT&apos;S NEXT.</small>
          </span>
        </Link>

        <div className="auth-product">ZIK CREWVAULT</div>

        <p className="auth-eyebrow">
          {mode === "login" ? "WELCOME BACK" : "START BUILDING"}
        </p>
        <h1>{mode === "login" ? "Sign in to your workspace" : "Create your workspace"}</h1>
        <p className="auth-description">
          {mode === "login"
            ? "Access your projects, teams and financial operations."
            : "Set up your organization and become its owner."}
        </p>

        <form onSubmit={submit} className="auth-form">
          {mode === "register" && (
            <>
              <label>
                Your name
                <input required minLength={2} maxLength={80} value={name}
                  onChange={(e) => setName(e.target.value)} autoComplete="name" />
              </label>
              <label>
                Organization name
                <input required minLength={2} maxLength={100} value={organizationName}
                  onChange={(e) => setOrganizationName(e.target.value)} />
              </label>
            </>
          )}

          <label>
            Email address
            <input required type="email" maxLength={254} value={email}
              onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          </label>

          <label>
            Password
            <input required type="password" minLength={mode === "register" ? 12 : 1}
              maxLength={128} value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === "login" ? "current-password" : "new-password"} />
            {mode === "register" && <small>Use at least 12 characters.</small>}
          </label>

          {error && <p className="auth-error" role="alert">{error}</p>}

          <button className="auth-submit" type="submit" disabled={busy}>
            {busy ? "Please wait..." : mode === "login" ? "Sign in" : "Create account"}
          </button>
        </form>

        <p className="auth-switch">
          {mode === "login" ? "New to CrewVault?" : "Already have an account?"}{" "}
          <Link href={mode === "login" ? "/register" : "/login"}>
            {mode === "login" ? "Create an account" : "Sign in"}
          </Link>
        </p>

        <div className="auth-footer">POWERED BY ZIK TECHNOLOGIES</div>
      </section>
    </main>
  );
}
