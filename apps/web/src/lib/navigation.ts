export const navigation = [
  {
    label: "WORKSPACE",
    items: [
      { name: "Overview", href: "/dashboard", icon: "◫" },
      { name: "Projects", href: "/projects", icon: "▦" },
      { name: "Tasks", href: "/tasks", icon: "✓" },
    ],
  },
  {
    label: "FINANCIAL OPERATIONS",
    items: [
      { name: "Finance", href: "/finance", icon: "◈" },
      { name: "Cards", href: "/cards", icon: "▤" },
      { name: "Transactions", href: "/transactions", icon: "⇄" },
    ],
  },
  {
    label: "ACCOUNTABILITY",
    items: [
      { name: "Evidence", href: "/evidence", icon: "▧" },
      { name: "Intelligence", href: "/intelligence", icon: "✳" },
      { name: "Approvals", href: "/approvals", icon: "◎" },
    ],
  },
  {
    label: "ADMINISTRATION",
    items: [
      { name: "Reports", href: "/reports", icon: "▥" },
      { name: "Audit trail", href: "/audit", icon: "≡" },
      { name: "Team", href: "/team", icon: "♧" },
    ],
  },
];

export const pageContent: Record<string, {
  eyebrow: string;
  title: string;
  description: string;
  stat: string;
  statLabel: string;
  action: string;
  emptyTitle: string;
  emptyDescription: string;
}> = {
  projects: {
    eyebrow: "WORKSPACE / PROJECTS",
    title: "Projects",
    description: "Organize campaigns, budgets, responsibilities and execution in one place.",
    stat: "0",
    statLabel: "Active projects",
    action: "Create project",
    emptyTitle: "Your projects start here",
    emptyDescription: "Create your first project to organize its budget, team, tasks and financial activity.",
  },
  tasks: {
    eyebrow: "WORKSPACE / TASKS",
    title: "Tasks & assignments",
    description: "Connect every assignment to an owner, budget, deadline and expected deliverable.",
    stat: "0",
    statLabel: "Open assignments",
    action: "Create task",
    emptyTitle: "No assignments yet",
    emptyDescription: "Tasks will appear here when work is assigned to your team.",
  },
  finance: {
    eyebrow: "FINANCIAL OPERATIONS / FINANCE",
    title: "Financial operations",
    description: "Manage project budgets, allocations and financial accountability.",
    stat: "₦0",
    statLabel: "Allocated budget",
    action: "Create budget",
    emptyTitle: "Your financial overview",
    emptyDescription: "Project budgets and allocations will appear here as your organization gets started.",
  },
  cards: {
    eyebrow: "FINANCIAL OPERATIONS / CARDS",
    title: "Virtual cards",
    description: "Manage connected VIBED cards and monitor their operational status.",
    stat: "0",
    statLabel: "Connected cards",
    action: "Issue a card",
    emptyTitle: "No cards connected",
    emptyDescription: "Your organization's connected card accounts will be displayed here.",
  },
  transactions: {
    eyebrow: "FINANCIAL OPERATIONS / TRANSACTIONS",
    title: "Transactions",
    description: "Track expenditure and associate transactions with projects and assignments.",
    stat: "0",
    statLabel: "Recorded transactions",
    action: "View activity",
    emptyTitle: "No transactions recorded",
    emptyDescription: "Connected financial activity will appear here when transactions are received.",
  },
  evidence: {
    eyebrow: "ACCOUNTABILITY / EVIDENCE",
    title: "Evidence center",
    description: "Organize receipts, submitted deliverables and supporting documentation.",
    stat: "0",
    statLabel: "Evidence records",
    action: "Submit evidence",
    emptyTitle: "No evidence submitted",
    emptyDescription: "Receipts and deliverable evidence will be organized here. A receipt alone does not establish task completion.",
  },
  intelligence: {
    eyebrow: "ACCOUNTABILITY / INTELLIGENCE",
    title: "Financial intelligence",
    description: "Identify inconsistencies, missing documentation and accountability risks.",
    stat: "0",
    statLabel: "Assessments",
    action: "Review assessments",
    emptyTitle: "Intelligence workspace",
    emptyDescription: "Evidence assessments and financial insights will appear here as operational data becomes available.",
  },
  approvals: {
    eyebrow: "ACCOUNTABILITY / APPROVALS",
    title: "Approval center",
    description: "Review submitted work and make accountable management decisions.",
    stat: "0",
    statLabel: "Pending approvals",
    action: "Review queue",
    emptyTitle: "Nothing awaiting approval",
    emptyDescription: "Submissions requiring a manager's decision will appear here.",
  },
  reports: {
    eyebrow: "ADMINISTRATION / REPORTS",
    title: "Reports & performance",
    description: "Understand project expenditure, execution and accountability across your organization.",
    stat: "0",
    statLabel: "Reports generated",
    action: "Generate report",
    emptyTitle: "Your reporting workspace",
    emptyDescription: "Reports will become available as projects and financial activity are recorded.",
  },
  audit: {
    eyebrow: "ADMINISTRATION / AUDIT",
    title: "Audit trail",
    description: "Review recorded actions, financial events, evidence changes and approval decisions.",
    stat: "0",
    statLabel: "Recorded events",
    action: "Review activity",
    emptyTitle: "No audit events yet",
    emptyDescription: "Recorded organizational actions will appear here as the platform is used.",
  },
  team: {
    eyebrow: "ADMINISTRATION / TEAM",
    title: "Team management",
    description: "Organize team members, responsibilities and access permissions.",
    stat: "1",
    statLabel: "Workspace owner",
    action: "Invite member",
    emptyTitle: "Build your team",
    emptyDescription: "Team members and their assigned roles will be managed here.",
  },
};
