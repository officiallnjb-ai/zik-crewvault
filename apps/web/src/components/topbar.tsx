"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { navigation } from "@/lib/navigation";

export function Topbar() {
  const pathname = usePathname();
  const current = navigation.flatMap((group) => group.items)
    .find((item) => item.href === pathname);

  return (
    <header className="topbar">
      <div className="topbar-location">
        <span className="mobile-brand">Z<span>IK</span></span>
        <span className="breadcrumb-muted">Workspace</span>
        <span className="breadcrumb-divider">/</span>
        <strong>{current?.name ?? "Overview"}</strong>
      </div>

      <div className="topbar-actions">
        <span className="environment-tag">DEVELOPMENT</span>
        <button className="icon-button" aria-label="Notifications">
          ♧
        </button>
        <div className="profile">
          <span className="profile-avatar">Z</span>
          <span className="profile-name">Workspace owner</span>
        </div>
        <Link href="/team" className="mobile-profile" aria-label="Team">
          Z
        </Link>
      </div>
    </header>
  );
}
