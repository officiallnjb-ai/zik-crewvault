import test from "node:test";
import assert from "node:assert/strict";
import {
  emailIsConfigured,
  sendTransactionalEmail,
} from "../src/lib/email.ts";

const keys = ["RESEND_API_KEY", "EMAIL_FROM", "APP_ORIGIN"];

test("email delivery reports NOT_CONFIGURED without credentials", async () => {
  const previous = Object.fromEntries(keys.map(k => [k, process.env[k]]));
  const originalFetch = globalThis.fetch;

  try {
    for (const key of keys) delete process.env[key];

    assert.equal(emailIsConfigured(), false);

    const result = await sendTransactionalEmail({
      to: "employee@example.com",
      subject: "Test",
      html: "<p>Test</p>",
      text: "Test",
    });

    assert.equal(result.status, "NOT_CONFIGURED");
  } finally {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
    globalThis.fetch = originalFetch;
  }
});

test("email delivery handles a successful Resend response", async () => {
  const previous = Object.fromEntries(keys.map(k => [k, process.env[k]]));
  const originalFetch = globalThis.fetch;

  try {
    process.env.RESEND_API_KEY = "test-key";
    process.env.EMAIL_FROM = "CrewVault Test <test@example.com>";
    process.env.APP_ORIGIN = "https://crewvault.example.com";

    globalThis.fetch = async () =>
      new Response(JSON.stringify({ id: "test-message-id" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });

    assert.equal(emailIsConfigured(), true);

    const result = await sendTransactionalEmail({
      to: "employee@example.com",
      subject: "Test",
      html: "<p>Test</p>",
      text: "Test",
    });

    assert.equal(result.status, "SENT");
    assert.equal(result.messageId, "test-message-id");
  } finally {
    globalThis.fetch = originalFetch;
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});

test("email delivery handles provider rejection safely", async () => {
  const previous = Object.fromEntries(keys.map(k => [k, process.env[k]]));
  const originalFetch = globalThis.fetch;

  try {
    process.env.RESEND_API_KEY = "test-key";
    process.env.EMAIL_FROM = "CrewVault Test <test@example.com>";
    process.env.APP_ORIGIN = "https://crewvault.example.com";

    globalThis.fetch = async () =>
      new Response(JSON.stringify({ message: "Rejected" }), {
        status: 422,
      });

    const result = await sendTransactionalEmail({
      to: "employee@example.com",
      subject: "Test",
      html: "<p>Test</p>",
      text: "Test",
    });

    assert.equal(result.status, "FAILED");
    assert.equal(result.error, "Email provider rejected the message.");
  } finally {
    globalThis.fetch = originalFetch;
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});
