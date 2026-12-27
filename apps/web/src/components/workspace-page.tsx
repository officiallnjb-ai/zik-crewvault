import Link from "next/link";
import { pageContent } from "@/lib/navigation";

export function WorkspacePage({ page }: { page: string }) {
  const content = pageContent[page];

  if (!content) return null;

  return (
    <div className="page-container">
      <div className="page-heading">
        <div>
          <p className="eyebrow">{content.eyebrow}</p>
          <h1>{content.title}</h1>
          <p className="page-description">{content.description}</p>
        </div>
        <button className="primary-button" disabled>
          <span>＋</span> {content.action}
        </button>
      </div>

      <section className="stat-grid">
        <div className="stat-card">
          <span className="stat-label">{content.statLabel}</span>
          <strong className="stat-value">{content.stat}</strong>
          <span className="stat-note">Awaiting workspace activity</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Workspace</span>
          <strong className="stat-value">Ready</strong>
          <span className="stat-note">Development environment</span>
        </div>
      </section>

      <section className="content-panel empty-panel">
        <div className="empty-icon">◇</div>
        <h2>{content.emptyTitle}</h2>
        <p>{content.emptyDescription}</p>
        <span className="coming-label">WORKSPACE INITIALIZED</span>
      </section>

      <div className="page-bottom-note">
        <span className="status-dot" />
        This workspace is connected to the CREWVAULT application shell.
      </div>
    </div>
  );
}

export function DashboardPage() {
  return (
    <div className="page-container dashboard-page">
      <div className="welcome-row">
        <div>
          <p className="eyebrow">ZIK CREWVAULT / OVERVIEW</p>
          <h1>Command center<span className="lime-period">.</span></h1>
          <p className="page-description">
            Your projects, money and execution accountability in one place.
          </p>
        </div>
        <div className="date-display">
          <span className="status-dot" />
          DEVELOPMENT WORKSPACE
        </div>
      </div>

      <section className="hero-panel">
        <div className="hero-content">
          <span className="hero-kicker">FINANCIAL ACCOUNTABILITY, REDEFINED</span>
          <h2>Every transaction<br />should have a purpose.</h2>
          <p>
            Connect expenditure to the work it funds, collect supporting
            evidence and keep management decisions accountable.
          </p>
          <Link href="/projects" className="hero-link">
            Explore your workspace <span>↗</span>
          </Link>
        </div>
        <div className="hero-graphic" aria-hidden="true">
          <div className="orbit orbit-one" />
          <div className="orbit orbit-two" />
          <div className="orbit-core">Z</div>
          <span className="orbit-node node-one">₦</span>
          <span className="orbit-node node-two">✓</span>
          <span className="orbit-node node-three">↗</span>
        </div>
      </section>

      <div className="section-heading">
        <div>
          <p className="eyebrow">YOUR ORGANIZATION</p>
          <h2>Operational overview</h2>
        </div>
        <span className="muted-label">INITIAL WORKSPACE</span>
      </div>

      <section className="stat-grid dashboard-stats">
        {[
          ["₦0", "Total allocated budget", "Across all projects"],
          ["0", "Active projects", "Projects in progress"],
          ["0", "Recorded transactions", "Financial activity"],
          ["0", "Pending approvals", "Awaiting management"],
        ].map(([value, label, note]) => (
          <div className="stat-card" key={label}>
            <span className="stat-label">{label}</span>
            <strong className="stat-value">{value}</strong>
            <span className="stat-note">{note}</span>
          </div>
        ))}
      </section>

      <div className="dashboard-lower">
        <section className="content-panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">GET STARTED</p>
              <h2>Build your first project</h2>
            </div>
            <span className="panel-symbol">↗</span>
          </div>
          <p className="panel-description">
            Establish a project, define its budget and assign work before
            connecting financial activity.
          </p>
          <Link href="/projects" className="text-link">
            Open projects <span>→</span>
          </Link>
        </section>

        <section className="content-panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">ACCOUNTABILITY PRINCIPLE</p>
              <h2>Evidence matters.</h2>
            </div>
            <span className="panel-symbol">◎</span>
          </div>
          <p className="panel-description">
            A receipt documents a purchase. It does not independently prove
            that the assigned work was completed. Manager approval remains
            essential.
          </p>
          <Link href="/evidence" className="text-link">
            Explore evidence center <span>→</span>
          </Link>
        </section>
      </div>

      <div className="page-bottom-note">
        <span className="status-dot" />
        Your workspace is initialized. Live financial data has not yet been connected.
      </div>
    </div>
  );
}
