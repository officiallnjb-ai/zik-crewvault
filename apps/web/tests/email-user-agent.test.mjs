import test from "node:test";
import assert from "node:assert/strict";
import { sendTransactionalEmail } from "../src/lib/email.ts";

test("Resend requests identify the CREWVAULT mail client", async () => {
  const names = ["RESEND_API_KEY", "EMAIL_FROM", "APP_ORIGIN"];
  const previous = Object.fromEntries(names.map(n => [n, process.env[n]]));
  const originalFetch = globalThis.fetch;

  try {
    process.env.RESEND_API_KEY = "re_test_key";
    process.env.EMAIL_FROM = "onboarding@resend.dev";
    process.env.APP_ORIGIN = "https://crewvault.full-shore.boxd.sh";

    globalThis.fetch = async (_url, options) => {
      assert.equal(options.headers["User-Agent"], "ZIK-CREWVAULT-Mailer/1.0");
      assert.equal(options.headers["Accept"], "application/json");
      return new Response(JSON.stringify({ id: "test-message-id" }), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      });
    };

    const result = await sendTransactionalEmail({
      to: "test@example.com",
      subject: "Test",
      html: "<p>Test</p>",
      text: "Test"
    });

    assert.equal(result.status, "SENT");
    assert.equal(result.messageId, "test-message-id");
  } finally {
    globalThis.fetch = originalFetch;
    for (const name of names) {
      if (previous[name] === undefined) delete process.env[name];
      else process.env[name] = previous[name];
    }
  }
});
