"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { navigation } from "@/lib/navigation";

type Account = { name?: string | null; email?: string };

export function Topbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [account, setAccount] = useState<Account | null>(null);
  const [busy, setBusy] = useState(false);

  const current = navigation.flatMap((group) => group.items)
    .find((item) => item.href === pathname);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { credentials: "same-origin", cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Session unavailable");
        return response.json();
      })
      .then((data) => {
        if (active) setAccount(data.user);
      })
      .catch(() => {
        if (active) router.replace("/login");
      });
    return () => { active = false; };
  }, [router]);

  async function logout() {
    if (busy) return;
    setBusy(true);
    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
      });
      if (!response.ok) throw new Error("Logout failed");
      router.replace("/login");
      router.refresh();
    } catch {
      setBusy(false);
    }
  }

  return (
    <header className="topbar">
      <div className="topbar-location">
        <span className="mobile-brand">Z<span>IK</span></span>
        <span className="breadcrumb-muted">Workspace</span>
        <span className="breadcrumb-divider">/</span>
        <strong>{current?.name ?? "Overview"}</strong>
      </div>
      <div className="topbar-actions">
        <span className="environment-tag">ZIK CREWVAULT</span>
        <div className="profile">
          <span className="profile-avatar">
            {(account?.name || account?.email || "Z").charAt(0).toUpperCase()}
          </span>
          <span className="profile-name">{account?.name || account?.email || "Loading account..."}</span>
        </div>
        <button type="button" className="logout-button" onClick={logout} disabled={busy}>
          {busy ? "Signing out..." : "Sign out"}
        </button>
        <Link href="/team" className="mobile-profile" aria-label="Team">Z</Link>
      </div>
    </header>
  );
}
