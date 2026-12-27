"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { navigation } from "@/lib/navigation";

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="sidebar">
      <Link href="/dashboard" className="brand">
        <span className="brand-mark">Z</span>
        <span className="brand-copy">
          <strong>ZIK TECHNOLOGIES</strong>
          <small>BUILD WHAT&apos;S NEXT.</small>
        </span>
      </Link>

      <div className="product-label">
        <span className="product-dot" />
        CREWVAULT
        <span className="product-version">WORKSPACE</span>
      </div>

      <nav className="side-navigation">
        {navigation.map((group) => (
          <div className="nav-group" key={group.label}>
            <p className="nav-heading">{group.label}</p>
            {group.items.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`nav-link ${active ? "active" : ""}`}
                  aria-current={active ? "page" : undefined}
                >
                  <span className="nav-icon">{item.icon}</span>
                  <span>{item.name}</span>
                  {item.href === "/approvals" && (
                    <span className="nav-count">0</span>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="sidebar-bottom">
        <div className="security-indicator">
          <span className="status-dot" />
          <div>
            <strong>Workspace status</strong>
            <small>Development environment</small>
          </div>
        </div>
        <div className="sidebar-footer">
          <span>ZIK TECHNOLOGIES</span>
          <span>© 2026</span>
        </div>
      </div>
    </aside>
  );
}
