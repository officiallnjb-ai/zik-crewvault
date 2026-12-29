export type EmailDelivery = {
  status: "SENT" | "NOT_CONFIGURED" | "FAILED";
  messageId?: string;
  error?: string;
};

export function emailIsConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM && process.env.APP_ORIGIN);
}

export async function sendTransactionalEmail(input: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<EmailDelivery> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from || !process.env.APP_ORIGIN) return { status: "NOT_CONFIGURED" };

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Accept": "application/json", "User-Agent": "ZIK-CREWVAULT-Mailer/1.0" },
      body: JSON.stringify({ from, to: [input.to], subject: input.subject, html: input.html, text: input.text }),
      cache: "no-store",
    });
    const data = await response.json().catch(() => ({})) as { id?: string; message?: string };
    if (!response.ok || !data.id) return { status: "FAILED", error: "Email provider rejected the message." };
    return { status: "SENT", messageId: data.id };
  } catch {
    return { status: "FAILED", error: "Email provider could not be reached." };
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>\"']/g, (char) => { const entities: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }; return entities[char] ?? char; });
}

export async function sendInvitationEmail(input: { to: string; organization: string; role: string; url: string }): Promise<EmailDelivery> {
  const organization = escapeHtml(input.organization);
  const role = escapeHtml(input.role);
  const url = escapeHtml(input.url);
  return sendTransactionalEmail({
    to: input.to,
    subject: `You're invited to join ${input.organization} on ZIK CREWVAULT`,
    html: `<div style="font-family:Arial,sans-serif;background:#090d09;color:#fff;padding:32px"><p style="color:#a3e635;font-weight:bold">ZIK TECHNOLOGIES · CREWVAULT</p><h1>You're invited</h1><p>You've been invited to join <strong>${organization}</strong> as <strong>${role}</strong>.</p><p><a href="${url}" style="display:inline-block;background:#a3e635;color:#090d09;padding:14px 22px;border-radius:10px;text-decoration:none;font-weight:bold">Review invitation</a></p><p>This invitation expires in seven days. If you weren't expecting it, you can ignore this email.</p><p style="color:#999">BUILD WHAT'S NEXT.</p></div>`,
    text: `You've been invited to join ${input.organization} on ZIK CREWVAULT as ${input.role}. Open: ${input.url}. This invitation expires in seven days.`,
  });
}

export async function sendInvitationVerificationEmail(input: { to: string; organization: string; url: string }): Promise<EmailDelivery> {
  const organization = escapeHtml(input.organization);
  const url = escapeHtml(input.url);
  return sendTransactionalEmail({
    to: input.to,
    subject: "Verify your email to join ZIK CREWVAULT",
    html: `<div style="font-family:Arial,sans-serif;background:#090d09;color:#fff;padding:32px"><p style="color:#a3e635;font-weight:bold">ZIK TECHNOLOGIES · CREWVAULT</p><h1>Verify your email</h1><p>Confirm this email address to join <strong>${organization}</strong>.</p><p><a href="${url}" style="display:inline-block;background:#a3e635;color:#090d09;padding:14px 22px;border-radius:10px;text-decoration:none;font-weight:bold">Verify and join</a></p><p>This link expires in 30 minutes and can only be used once.</p></div>`,
    text: `Verify your email to join ${input.organization}: ${input.url}. This link expires in 30 minutes and can only be used once.`,
  });
}
