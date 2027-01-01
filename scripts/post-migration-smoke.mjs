const baseUrl = (process.env.CREWVAULT_BASE_URL || "").replace(/\/$/, "");
const email = process.env.CREWVAULT_TEST_EMAIL || "";
const password = process.env.CREWVAULT_TEST_PASSWORD || "";

if (!baseUrl || !email || !password) {
  console.error("Set CREWVAULT_BASE_URL, CREWVAULT_TEST_EMAIL and CREWVAULT_TEST_PASSWORD.");
  process.exit(2);
}

async function request(path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, options);
  const body = await response.json().catch(() => null);
  return { response, body };
}

const failures = [];
function check(name, condition, detail = "") {
  if (condition) console.log(`PASS  ${name}`);
  else {
    console.error(`FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
    failures.push(name);
  }
}

const health = await request("/api/health");
check("Render application and Neon database health", health.response.status === 200 && health.body?.status === "healthy" && health.body?.database === "connected", `HTTP ${health.response.status}`);
if (health.response.status !== 200) process.exit(1);

const login = await request("/api/auth/login", {
  method: "POST",
  headers: { "Content-Type": "application/json", Origin: baseUrl },
  body: JSON.stringify({ email, password }),
});
check("Authentication login", login.response.status === 200, `HTTP ${login.response.status}`);
if (login.response.status !== 200) process.exit(1);

const setCookies = login.response.headers.getSetCookie?.() ?? [];
const cookie = setCookies.map((value) => value.split(";", 1)[0]).join("; ");
check("Session cookie issued", cookie.length > 0);
if (!cookie) process.exit(1);

const me = await request("/api/auth/me", { headers: { Cookie: cookie } });
check("Authenticated session read", me.response.status === 200 && me.body?.authenticated === true, `HTTP ${me.response.status}`);
if (me.response.status !== 200) process.exit(1);

const membership = me.body?.user?.memberships?.find((item) => item.status === "ACTIVE");
const organizationId = membership?.organizationId ?? membership?.organization?.id;
const role = membership?.role;
check("Active organization membership", Boolean(organizationId));
if (!organizationId) process.exit(1);

const permission = {
  OWNER: { finance: true, reports: true, audit: true, budgets: true },
  ADMIN: { finance: true, reports: true, audit: true, budgets: true },
  MANAGER: { finance: false, reports: true, audit: false, budgets: true },
  FINANCE: { finance: true, reports: true, audit: true, budgets: true },
  EMPLOYEE: { finance: false, reports: false, audit: false, budgets: false },
  VIEWER: { finance: true, reports: true, audit: false, budgets: true },
}[role] ?? { finance: false, reports: false, audit: false, budgets: false };

const checks = [
  ["Projects API", "/api/projects", 200],
  ["Tasks API", "/api/tasks", 200],
  ["Expenses API", "/api/expenses", 200],
  ["Evidence API", "/api/evidence", 200],
  ["Finance summary permission boundary", "/api/finance/summary", permission.budgets ? 200 : 403],
  ["Ledger reconciliation permission boundary", "/api/finance/reconciliation", permission.finance ? 200 : 403],
  ["Reports permission boundary", "/api/reports", permission.reports ? 200 : 403],
  ["Intelligence permission boundary", "/api/intelligence", permission.reports ? 200 : 403],
  ["Audit permission boundary", "/api/audit", permission.audit ? 200 : 403],
];

for (const [name, path, expected] of checks) {
  const result = await request(`${path}?organizationId=${encodeURIComponent(organizationId)}`, { headers: { Cookie: cookie } });
  check(name, result.response.status === expected, `expected HTTP ${expected}, received ${result.response.status}`);
}

if (failures.length) {
  console.error(`\n${failures.length} post-migration smoke check(s) failed.`);
  process.exit(1);
}
console.log(`\nAll post-migration smoke checks passed for role ${role}.`);
