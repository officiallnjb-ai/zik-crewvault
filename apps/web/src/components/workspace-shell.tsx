import { Sidebar } from "@/components/sidebar";
import { Topbar } from "@/components/topbar";

export function WorkspaceShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="application-shell">
      <Sidebar />
      <div className="main-column">
        <Topbar />
        <main className="main-content">{children}</main>
        <footer className="main-footer">
          <span>ZIK CREWVAULT</span>
          <span>Financial accountability beyond the transaction.</span>
        </footer>
      </div>
    </div>
  );
}
