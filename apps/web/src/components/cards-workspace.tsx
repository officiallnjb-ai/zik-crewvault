"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type Membership = {
  id: string;
  role: string;
  organization: {
    id: string;
    name: string;
    slug: string;
    currency: string;
  };
};

type CardTopUp = {
  id: string;
  amount: number | string;
  currency: string;
  status: string;
  createdAt: string;
};

type CardRecord = {
  id: string;
  providerCardId?: string | null;
  type: "STANDARD" | "ONLINE_ONLY";
  status: string;
  last4?: string | null;
  brand?: string | null;
  currency: string;
  displayName?: string | null;
  createdAt: string;
  topUps: CardTopUp[];
  _count: { topUps: number };
};

type ApiMessage = {
  error?: string;
  message?: string;
  card?: Partial<CardRecord>;
  topup?: {
    id: string;
    status: string;
    amount: number | string;
  };
  processing?: boolean;
  chargedUsd?: number | null;
  providerBalanceUsd?: number | null;
};

const panel: React.CSSProperties = {
  background: "#111914",
  border: "1px solid #29372e",
  borderRadius: 16,
  padding: 22,
};

const field: React.CSSProperties = {
  width: "100%",
  minHeight: 46,
  padding: "11px 13px",
  borderRadius: 9,
  border: "1px solid #35453a",
  background: "#0b100d",
  color: "#edf5ee",
  fontSize: 14,
  outline: "none",
};

const button: React.CSSProperties = {
  minHeight: 44,
  padding: "10px 17px",
  borderRadius: 9,
  border: "1px solid #b5f36b",
  background: "#b5f36b",
  color: "#10170d",
  fontWeight: 750,
  cursor: "pointer",
};

const secondaryButton: React.CSSProperties = {
  ...button,
  background: "transparent",
  color: "#c8f58e",
};

function money(value: number | string, currency = "USD") {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return `${currency} —`;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
  }).format(amount);
}

function dateLabel(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : date.toLocaleString();
}

function statusColor(status: string) {
  if (status === "ACTIVE" || status === "COMPLETED") return "#b5f36b";
  if (status === "FAILED" || status === "TERMINATED") return "#ff8989";
  return "#f4ce77";
}

export function CardsWorkspace() {
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [organizationId, setOrganizationId] = useState("");
  const [cards, setCards] = useState<CardRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [issuing, setIssuing] = useState(false);
  const [fundingCard, setFundingCard] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [authenticated, setAuthenticated] = useState(false);

  const [cardType, setCardType] = useState<"STANDARD" | "ONLINE_ONLY">("STANDARD");
  const [displayName, setDisplayName] = useState("");
  const [phone, setPhone] = useState("");
  const [fundingAmounts, setFundingAmounts] = useState<Record<string, string>>({});

  const selectedMembership = useMemo(
    () => memberships.find((item) => item.organization.id === organizationId),
    [memberships, organizationId],
  );

  const isOwner = selectedMembership?.role === "OWNER";

  const loadCards = useCallback(async (orgId: string) => {
    if (!orgId) {
      setCards([]);
      return;
    }

    const response = await fetch(
      `/api/cards?organizationId=${encodeURIComponent(orgId)}`,
      { cache: "no-store" },
    );
    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data.error || "Unable to load cards.");
    }

    setCards(Array.isArray(data.cards) ? data.cards : []);
  }, []);

  const initialize = useCallback(async () => {
    setError("");
    setLoading(true);

    try {
      const response = await fetch("/api/auth/me", { cache: "no-store" });
      const data = await response.json().catch(() => ({}));

      if (!response.ok || !data.authenticated || !data.user) {
        setAuthenticated(false);
        throw new Error("Your session has expired. Please sign in again.");
      }

      setAuthenticated(true);

      const activeMemberships: Membership[] = Array.isArray(data.user.memberships)
        ? data.user.memberships
        : [];

      setMemberships(activeMemberships);

      if (activeMemberships.length === 0) {
        setOrganizationId("");
        setCards([]);
        return;
      }

      const nextId = activeMemberships[0].organization.id;

      setOrganizationId(nextId);
      await loadCards(nextId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load your workspace.");
    } finally {
      setLoading(false);
    }
  }, [loadCards]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void initialize();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [initialize]);

  async function refresh() {
    setError("");
    setNotice("");
    setRefreshing(true);
    try {
      await loadCards(organizationId);
      setNotice("Card records refreshed.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Refresh failed.");
    } finally {
      setRefreshing(false);
    }
  }

  async function changeOrganization(nextId: string) {
    setOrganizationId(nextId);
    setError("");
    setNotice("");
    setCards([]);
    setLoading(true);
    try {
      await loadCards(nextId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load this organization.");
    } finally {
      setLoading(false);
    }
  }

  async function issueCard(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!organizationId || !isOwner || issuing) return;

    setError("");
    setNotice("");

    if (cardType === "STANDARD" && !/^\+[1-9]\d{7,14}$/.test(phone.trim())) {
      setError("Enter a valid international phone number, including the + country code.");
      return;
    }

    if (cards.some((card) => card.status === "PENDING")) {
      setError("A card request is already pending. Refresh and check its status before issuing another card.");
      return;
    }

    setIssuing(true);

    try {
      const response = await fetch("/api/cards", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify({
          organizationId,
          type: cardType,
          ...(cardType === "STANDARD" ? { phone: phone.trim() } : {}),
          ...(displayName.trim() ? { displayName: displayName.trim() } : {}),
        }),
      });

      const data: ApiMessage = await response.json().catch(() => ({}));

      if (!response.ok && response.status !== 202) {
        throw new Error(data.error || "Card issuance failed.");
      }

      setNotice(
        data.message ||
          (data.processing
            ? "Card issuance is pending provider confirmation. Do not submit another request."
            : "Card request received."),
      );

      setDisplayName("");
      setPhone("");
      await loadCards(organizationId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Card issuance could not be confirmed.");
      // An uncertain network outcome must never trigger an automatic retry.
      try {
        await loadCards(organizationId);
      } catch {
        // Keep the original uncertainty message visible.
      }
    } finally {
      setIssuing(false);
    }
  }

  async function topUpCard(card: CardRecord) {
    if (!organizationId || !isOwner || fundingCard) return;

    const amountText = fundingAmounts[card.id] ?? "";
    const amount = Number(amountText);

    if (!Number.isFinite(amount) || amount <= 0 || Math.round(amount * 100) !== amount * 100) {
      setError("Enter a valid amount with no more than two decimal places.");
      return;
    }

    if (card.topUps.some((topUp) => topUp.status === "PENDING")) {
      setError("This card already has a pending top-up. Refresh its status before attempting another.");
      return;
    }

    const minimum =
      card.type === "ONLINE_ONLY" ? 5 : card._count.topUps === 0 ? 10 : 9;

    if (amount < minimum) {
      setError(`The minimum top-up for this card is ${money(minimum)}.`);
      return;
    }

    setError("");
    setNotice("");
    setFundingCard(card.id);

    try {
      const response = await fetch(
        `/api/cards/${encodeURIComponent(card.id)}/topup`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": crypto.randomUUID(),
          },
          body: JSON.stringify({ organizationId, amount }),
        },
      );

      const data: ApiMessage = await response.json().catch(() => ({}));

      if (!response.ok && response.status !== 202) {
        throw new Error(data.error || "Top-up request failed.");
      }

      setNotice(
        data.message ||
          (data.topup?.status === "COMPLETED"
            ? "Top-up completed."
            : "Top-up submitted. Its final status is awaiting confirmation."),
      );

      setFundingAmounts((previous) => ({ ...previous, [card.id]: "" }));
      await loadCards(organizationId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Top-up status could not be confirmed.");
      // Do not automatically retry a possibly accepted provider operation.
      try {
        await loadCards(organizationId);
      } catch {
        // Keep the original message visible.
      }
    } finally {
      setFundingCard("");
    }
  }

  const pendingCards = cards.filter((card) => card.status === "PENDING").length;
  const activeCards = cards.filter((card) => card.status === "ACTIVE").length;
  const pendingTopUps = cards.reduce(
    (total, card) =>
      total + card.topUps.filter((topUp) => topUp.status === "PENDING").length,
    0,
  );

  if (loading) {
    return (
      <div className="page-container">
        <p className="eyebrow">ZIK CREWVAULT / FINANCIAL OPERATIONS</p>
        <h1>Virtual cards</h1>
        <p className="page-description">Loading your organization and card records…</p>
      </div>
    );
  }

  return (
    <div className="page-container">
      <div style={{ display: "flex", justifyContent: "space-between", gap: 16, flexWrap: "wrap", alignItems: "flex-start" }}>
        <div>
          <p className="eyebrow">ZIK CREWVAULT / FINANCIAL OPERATIONS</p>
          <h1>Virtual cards<span className="lime-period">.</span></h1>
          <p className="page-description">
            Issue, monitor and fund organization cards with a traceable operation history.
          </p>
        </div>
        <button type="button" style={secondaryButton} onClick={() => void refresh()} disabled={refreshing || !organizationId}>
          {refreshing ? "Refreshing…" : "↻ Refresh records"}
        </button>
      </div>

      {error && (
        <div role="alert" style={{ ...panel, borderColor: "#7c3c3c", color: "#ffaaaa", marginTop: 20 }}>
          {error}
        </div>
      )}
      {notice && (
        <div role="status" style={{ ...panel, borderColor: "#58743d", color: "#c8f58e", marginTop: 20 }}>
          {notice}
        </div>
      )}

      {!authenticated ? (
        <section style={{ ...panel, marginTop: 22 }}>
          <h2>Sign-in required</h2>
          <p className="page-description">Sign in to access your organization’s card records.</p>
          <a className="text-link" href="/login">Go to sign in →</a>
        </section>
      ) : memberships.length === 0 ? (
        <section style={{ ...panel, marginTop: 22 }}>
          <h2>No active organization</h2>
          <p className="page-description">
            Your account does not currently have an active organization membership.
          </p>
        </section>
      ) : (
        <>
          <section style={{ ...panel, marginTop: 22 }}>
            <label htmlFor="cards-organization" style={{ display: "block", marginBottom: 9, color: "#a9b9ad", fontSize: 12, fontWeight: 700 }}>
              ORGANIZATION
            </label>
            <select
              id="cards-organization"
              value={organizationId}
              onChange={(event) => void changeOrganization(event.target.value)}
              style={{ ...field, maxWidth: 520 }}
            >
              {memberships.map((membership) => (
                <option key={membership.id} value={membership.organization.id}>
                  {membership.organization.name} — {membership.role}
                </option>
              ))}
            </select>
            <p style={{ color: "#93a197", fontSize: 12, marginTop: 10 }}>
              Your current access: <strong style={{ color: "#d8e6dc" }}>{selectedMembership?.role ?? "—"}</strong>
              {!isOwner && " · Card issuance and funding are restricted to the organization owner."}
            </p>
          </section>

          <section className="stat-grid" style={{ marginTop: 20 }}>
            {[
              [String(cards.length), "Total cards"],
              [String(activeCards), "Active cards"],
              [String(pendingCards), "Pending issuance"],
              [String(pendingTopUps), "Pending top-ups"],
            ].map(([value, label]) => (
              <div className="stat-card" key={label}>
                <span className="stat-label">{label}</span>
                <strong className="stat-value">{value}</strong>
                <span className="stat-note">Current organization</span>
              </div>
            ))}
          </section>

          {isOwner && (
            <section style={{ ...panel, marginTop: 22 }}>
              <p className="eyebrow">OWNER CONTROL</p>
              <h2 style={{ marginTop: 4 }}>Issue a virtual card</h2>
              <p className="page-description" style={{ marginBottom: 20 }}>
                Provider issuance charges apply. A newly issued card may still require its first top-up before activation.
              </p>

              <form onSubmit={issueCard} style={{ display: "grid", gap: 15, maxWidth: 650 }}>
                <div>
                  <label htmlFor="card-type" style={{ display: "block", marginBottom: 8, color: "#b9c8bd", fontSize: 13 }}>Card type</label>
                  <select id="card-type" value={cardType} onChange={(event) => setCardType(event.target.value as "STANDARD" | "ONLINE_ONLY")} style={field}>
                    <option value="STANDARD">Standard card</option>
                    <option value="ONLINE_ONLY">Online-only card</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="card-name" style={{ display: "block", marginBottom: 8, color: "#b9c8bd", fontSize: 13 }}>Card display name (optional)</label>
                  <input id="card-name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} maxLength={50} placeholder="e.g. Operations" style={field} />
                </div>

                {cardType === "STANDARD" && (
                  <div>
                    <label htmlFor="card-phone" style={{ display: "block", marginBottom: 8, color: "#b9c8bd", fontSize: 13 }}>Phone number with country code</label>
                    <input id="card-phone" type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="+2348012345678" required style={field} />
                    <p style={{ color: "#91a095", fontSize: 12, marginTop: 7 }}>Use international format, including the + prefix.</p>
                  </div>
                )}

                <button type="submit" style={{ ...button, justifySelf: "start", opacity: issuing || pendingCards > 0 ? 0.55 : 1 }} disabled={issuing || pendingCards > 0}>
                  {issuing ? "Submitting request…" : pendingCards > 0 ? "Resolve pending card first" : "＋ Issue card"}
                </button>
              </form>
            </section>
          )}

          <section style={{ marginTop: 28 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 15 }}>
              <div>
                <p className="eyebrow">CARD REGISTER</p>
                <h2>Organization cards</h2>
              </div>
              <span style={{ color: "#93a197", fontSize: 12 }}>{cards.length} record{cards.length === 1 ? "" : "s"}</span>
            </div>

            {cards.length === 0 ? (
              <div style={{ ...panel, textAlign: "center", padding: 36 }}>
                <div style={{ fontSize: 30, color: "#b5f36b" }}>◇</div>
                <h3>No cards yet</h3>
                <p className="page-description">
                  {isOwner
                    ? "Issue your organization’s first virtual card using the form above."
                    : "No virtual cards have been recorded for this organization."}
                </p>
              </div>
            ) : (
              <div style={{ display: "grid", gap: 15 }}>
                {cards.map((card) => {
                  const hasPendingTopUp = card.topUps.some((item) => item.status === "PENDING");
                  const minimum = card.type === "ONLINE_ONLY" ? 5 : card._count.topUps === 0 ? 10 : 9;

                  return (
                    <article key={card.id} style={panel}>
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 14, flexWrap: "wrap", alignItems: "flex-start" }}>
                        <div>
                          <p className="eyebrow">{card.type === "ONLINE_ONLY" ? "ONLINE-ONLY CARD" : "STANDARD CARD"}</p>
                          <h3 style={{ margin: "5px 0 8px" }}>{card.displayName || "Organization card"}</h3>
                          <p style={{ color: "#a8b7ac", fontSize: 13, margin: 0 }}>
                            {card.brand || "VIBED"} · {card.last4 ? `•••• ${card.last4}` : "Number not yet available"}
                          </p>
                        </div>
                        <span style={{ color: statusColor(card.status), fontSize: 12, fontWeight: 800, border: `1px solid ${statusColor(card.status)}`, borderRadius: 20, padding: "6px 11px" }}>
                          {card.status}
                        </span>
                      </div>

                      <div style={{ display: "flex", gap: 22, flexWrap: "wrap", marginTop: 18, color: "#a8b7ac", fontSize: 12 }}>
                        <span>Created: {dateLabel(card.createdAt)}</span>
                        <span>Top-ups: {card._count.topUps}</span>
                        <span>Currency: {card.currency}</span>
                      </div>

                      {isOwner && card.providerCardId && card.status !== "FAILED" && card.status !== "TERMINATED" && (
                        <div style={{ borderTop: "1px solid #29372e", marginTop: 18, paddingTop: 17 }}>
                          <h4 style={{ margin: "0 0 10px" }}>Add funds</h4>
                          {hasPendingTopUp ? (
                            <p style={{ color: "#f4ce77", fontSize: 13 }}>
                              A top-up is pending confirmation. Refresh the card records before making another funding request.
                            </p>
                          ) : (
                            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                              <input
                                aria-label={`Top-up amount for ${card.displayName || "card"}`}
                                type="number"
                                min={minimum}
                                step="0.01"
                                inputMode="decimal"
                                placeholder={`Minimum ${money(minimum)}`}
                                value={fundingAmounts[card.id] ?? ""}
                                onChange={(event) => setFundingAmounts((previous) => ({ ...previous, [card.id]: event.target.value }))}
                                style={{ ...field, width: 190 }}
                              />
                              <button type="button" style={button} disabled={Boolean(fundingCard)} onClick={() => void topUpCard(card)}>
                                {fundingCard === card.id ? "Submitting…" : "Top up"}
                              </button>
                            </div>
                          )}
                          <p style={{ color: "#8e9c92", fontSize: 11, marginTop: 9 }}>
                            Minimum amount: {money(minimum)}. Provider fees may apply. Pending requests cannot be safely repeated.
                          </p>
                        </div>
                      )}

                      <div style={{ borderTop: "1px solid #29372e", marginTop: 17, paddingTop: 14 }}>
                        <h4 style={{ margin: "0 0 10px", fontSize: 13 }}>Recent top-up activity</h4>
                        {card.topUps.length === 0 ? (
                          <p style={{ color: "#8e9c92", fontSize: 12 }}>No top-ups recorded.</p>
                        ) : (
                          <div style={{ display: "grid", gap: 9 }}>
                            {card.topUps.map((topUp) => (
                              <div key={topUp.id} style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", fontSize: 12 }}>
                                <span style={{ color: "#cbd7ce" }}>{money(topUp.amount, topUp.currency)} · {dateLabel(topUp.createdAt)}</span>
                                <strong style={{ color: statusColor(topUp.status) }}>{topUp.status}</strong>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <p style={{ color: "#829087", fontSize: 11, marginTop: 24 }}>
            Security: this workspace never displays or stores full card numbers, CVV values, PINs or one-time passwords.
            Provider confirmations and webhook reconciliation determine final operation status.
          </p>
        </>
      )}
    </div>
  );
}
